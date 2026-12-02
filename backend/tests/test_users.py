import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient, codes
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.routes import users as users_route
from core import security
from main import app
from models import User
from models.auth_token import AuthToken
from schemas.enums import TokenType

from .conftest import default_user_object, default_user_password


async def test_read_current_user(client: AsyncClient, default_user_headers):
    response = await client.get(
        app.url_path_for("get_current_user"), headers=default_user_headers
    )

    assert response.status_code == codes.OK
    body = response.json()
    # GET /me answers with the whole UserNoHash -- permissions, balance,
    # verification state and more -- so this checks the fields that say who
    # the user is rather than pinning the shape of the entire payload, which
    # would break again the next time anything is added to it.
    assert body["RCSID"] == default_user_object.RCSID
    assert body["first_name"] == default_user_object.first_name
    assert body["last_name"] == default_user_object.last_name
    # Never on its way out, whatever else changes.
    assert "hashed_password" not in body


async def test_resetting_a_password_with_a_token(
    client: AsyncClient, default_user: User, session: AsyncSession
):
    """A password reset goes through an emailed token, not a logged-in request.

    Only the token's SHA-256 is stored, so the plaintext cannot be read back
    out of the database -- which is the point of storing it that way. A test
    therefore has to mint the pair itself and insert the hash, exactly as
    create_token does, instead of calling the endpoint that emails one.
    """
    token = secrets.token_urlsafe(32)
    session.add(
        AuthToken(
            user_id=default_user.id,
            token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
            token_type=TokenType.PASSWORD_RESET,
            expires_at=datetime.now(UTC) + timedelta(minutes=15),
        )
    )
    await session.commit()

    new_password = SecretStr("testxxxxxx")
    reset = await client.post(
        f"/password-verification/{token}",
        json={
            "rcsid": default_user_object.RCSID,
            "new_password": new_password.get_secret_value(),
        },
    )

    assert reset.status_code == codes.OK, reset.text
    assert reset.json()["success"] is True

    stored = await session.scalar(
        select(User)
        .where(User.RCSID == default_user_object.RCSID)
        .execution_options(populate_existing=True)
    )
    assert stored is not None
    assert stored.hashed_password != default_user_object.hashed_password
    assert security.verify_password(
        new_password.get_secret_value(), stored.hashed_password
    )

    # The new password works at the door, and the old one no longer does.
    with_new = await client.post(
        app.url_path_for("login_user"),
        data={
            "username": default_user_object.RCSID,
            "password": new_password.get_secret_value(),
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert with_new.status_code == codes.OK, with_new.text

    with_old = await client.post(
        app.url_path_for("login_user"),
        data={
            "username": default_user_object.RCSID,
            "password": default_user_password,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert with_old.status_code == codes.UNAUTHORIZED


async def test_a_spent_token_cannot_be_used_again(
    client: AsyncClient, default_user: User, session: AsyncSession
):
    """One reset per token: used_at is stamped, and check_token refuses it after."""
    token = secrets.token_urlsafe(32)
    session.add(
        AuthToken(
            user_id=default_user.id,
            token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
            token_type=TokenType.PASSWORD_RESET,
            expires_at=datetime.now(UTC) + timedelta(minutes=15),
        )
    )
    await session.commit()

    body = {"rcsid": default_user_object.RCSID, "new_password": "testxxxxxx"}
    first = await client.post(f"/password-verification/{token}", json=body)
    assert first.json()["success"] is True

    second = await client.post(
        f"/password-verification/{token}",
        json={"rcsid": default_user_object.RCSID, "new_password": "somethingelse"},
    )

    assert second.json()["success"] is False
    # And the second attempt's password was not the one that stuck.
    stored = await session.scalar(
        select(User)
        .where(User.RCSID == default_user_object.RCSID)
        .execution_options(populate_existing=True)
    )
    assert stored is not None
    assert security.verify_password("testxxxxxx", stored.hashed_password)


@pytest.fixture
def no_verification_email(monkeypatch):
    """Signup emails a verification token; keep that off the wire.

    The endpoint already swallows a failure here, so without this the test
    still passes -- it just waits on a real Azure round-trip first, and tries
    to mail a made-up address.
    """

    async def sent(*args, **kwargs):
        return None

    monkeypatch.setattr(users_route, "create_email_token", sent)


async def test_register_new_user(
    client: AsyncClient, session: AsyncSession, no_verification_email
):
    response = await client.post(
        app.url_path_for("register_user"),
        json={
            "RCSID": "obamab",
            "RIN": "123456789",
            "first_name": "Barack",
            "last_name": "Obama",
            "major": "Political Science",
            "gender_identity": "male",
            "pronouns": "he_him",
            "password": "BarackObama",
            "is_graduating": False,
        },
    )

    assert response.status_code == codes.OK, response.text
    assert response.json() == {
        "RCSID": "obamab",
        "first_name": "Barack",
        "last_name": "Obama",
    }

    user = await session.scalar(select(User).where(User.RCSID == "obamab"))
    assert user is not None
    # Signing up does not verify you: that is what the emailed token is for.
    assert user.is_email_verified is False


async def test_registering_a_taken_rcsid_is_refused(
    client: AsyncClient, default_user: User, no_verification_email
):
    response = await client.post(
        app.url_path_for("register_user"),
        json={
            "RCSID": default_user_object.RCSID,
            "RIN": "987654321",
            "first_name": "Someone",
            "last_name": "Else",
            "major": "Mechanical Engineering",
            "gender_identity": "male",
            "pronouns": "he_him",
            "password": "BarackObama",
            "is_graduating": False,
        },
    )

    assert response.status_code == codes.CONFLICT
    assert "already exists" in response.json()["detail"]
