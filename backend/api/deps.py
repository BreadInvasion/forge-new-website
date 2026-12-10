import time
from collections.abc import AsyncGenerator
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from core import config, security
from core.session import async_session
from models.user import User
from schemas.enums import Permissions
from . import utils

reusable_oauth2 = OAuth2PasswordBearer(tokenUrl="login")


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    async with async_session() as session:
        try:
            yield session
        finally:
            await session.close()


DBSession = Annotated[AsyncSession, Depends(get_session)]

# Pagination, bounded where it enters rather than at each of the twenty call
# sites. Postgres refuses a negative LIMIT or OFFSET outright -- "LIMIT must
# not be negative" -- so without this a hand-written query string is a 500
# where it should be a 422. Zero is left alone: LIMIT 0 is a legal way to ask
# for none, and no upper bound is set here because that is a policy question
# about page size rather than a question about negatives.
Limit = Annotated[int, Query(ge=0)]
Offset = Annotated[int, Query(ge=0)]


async def get_current_user(
    session: AsyncSession = Depends(get_session),
    token: str = Depends(
        reusable_oauth2
    ),  # The token is pulled all the way from the calling request, thanks to Depends
) -> User:
    try:
        payload = jwt.decode(
            token, config.settings.SECRET_KEY, algorithms=[security.JWT_ALGORITHM]
        )
    except jwt.DecodeError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Could not validate credentials.",
        )
    # JWT guarantees payload will be unchanged (and thus valid), no errors here
    token_data = security.JWTTokenPayload(**payload)

    now = int(time.time())
    if now < token_data.issued_at or now > token_data.expires_at:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Could not validate credentials, token expired or not yet valid",
        )

    result = await session.execute(
        select(User).where(User.RCSID == token_data.sub).options(joinedload(User.roles))
    )
    user = result.unique().scalar_one_or_none()

    if not user or (token_data.user_id is not None and token_data.user_id != user.id):
        raise HTTPException(status_code=404, detail="User not found.")
    return user


class PermittedUserChecker:
    def __init__(self, required_permissions: set[Permissions]):
        self.required_permissions = required_permissions

    async def __call__(
        self,
        current_user: User = Depends(get_current_user),
    ) -> User:
        user_permissions = utils.resolve_role_permissions(current_user.roles)

        if Permissions.IS_SUPERUSER in user_permissions:
            return current_user

        if Permissions.LOCKOUT in user_permissions:
            raise HTTPException(
                status_code=403,
                detail="User access has been disabled by an administrator",
            )

        if not self.required_permissions.issubset(user_permissions):
            raise HTTPException(
                status_code=403, detail="User lacks required permissions"
            )

        return current_user
