"""No number a request carries may be negative.

Every case here pairs the refusal with a value that goes through, because a
422 on its own proves nothing: a body missing a field answers 422 too, and a
test that only checks the refusal passes just as happily when the bound it is
meant to cover has been taken out. The accepted value is what shows the body
is otherwise fine and the sign is the thing being refused.

Zero is accepted on purpose wherever it appears. A resource can be free, a
machine can cost nothing per hour, a slot its type marks allow_empty consumes
none of its material, and LIMIT 0 is a legal way to ask for no rows. The rule
is about negatives, not about zero.
"""

from decimal import Decimal

import pytest
import pytest_asyncio
from httpx import AsyncClient, codes
from sqlalchemy.ext.asyncio import AsyncSession

from models import User
from models.resource import Resource
from models.resource_slot import ResourceSlot

REFUSED = codes.UNPROCESSABLE_ENTITY


@pytest_asyncio.fixture
async def slot_id(session: AsyncSession, default_superuser: User) -> str:
    """A resource slot, which a machine type create request has to name."""
    resource = Resource(name="PLA", units="g", cost=Decimal("0.05"))
    slot = ResourceSlot(
        db_name="filament",
        display_name="Filament",
        valid_resources=[resource],
        allow_own_material=True,
        allow_empty=False,
    )
    session.add_all([resource, slot])
    await session.commit()
    return str(slot.id)


@pytest.mark.parametrize(
    "cost, expected",
    [
        pytest.param("0", codes.OK, id="free_is_fine"),
        pytest.param("1.50", codes.OK, id="a_real_price"),
        pytest.param("-0.00001", REFUSED, id="the_smallest_negative"),
        pytest.param("-5", REFUSED, id="plainly_negative"),
    ],
)
async def test_a_resource_price_cannot_be_negative(
    client: AsyncClient, default_user_headers, default_superuser: User, cost, expected
):
    """A resource's cost is multiplied by an amount and billed."""
    response = await client.post(
        "/resources/new",
        headers=default_user_headers,
        json={"name": "PLA", "units": "g", "cost": cost},
    )

    assert response.status_code == expected, response.text


@pytest.mark.parametrize(
    "rate, expected",
    [
        pytest.param("0", codes.OK, id="free_to_use"),
        pytest.param("2.25", codes.OK, id="a_real_rate"),
        pytest.param("-0.00001", REFUSED, id="the_smallest_negative"),
        pytest.param("-10", REFUSED, id="plainly_negative"),
    ],
)
async def test_a_machine_hourly_rate_cannot_be_negative(
    client: AsyncClient, default_user_headers, slot_id, rate, expected
):
    """The hourly rate is multiplied by the booked duration and billed."""
    response = await client.post(
        "/machinetypes/new",
        headers=default_user_headers,
        json={
            "name": "Prusa MK4",
            "resource_slot_ids": [slot_id],
            "cost_per_hour": rate,
            "free_reprint_limit": None,
        },
    )

    assert response.status_code == expected, response.text


@pytest.mark.parametrize(
    "priority, expected",
    [
        pytest.param(0, codes.OK, id="the_bottom"),
        pytest.param(500, codes.OK, id="somewhere_above"),
        pytest.param(-1, REFUSED, id="below_the_bottom"),
    ],
)
async def test_a_role_priority_cannot_be_negative(
    client: AsyncClient,
    default_user_headers,
    default_superuser: User,
    priority,
    expected,
):
    """Priority only ever gets compared, so a negative is not wrong so much as
    meaningless -- but nothing creates one and no role carries one."""
    response = await client.post(
        "/roles/new",
        headers=default_user_headers,
        json={
            "name": "Keyholder",
            "permissions": [],
            "inverse_permissions": [],
            "display_role": False,
            "priority": priority,
        },
    )

    assert response.status_code == expected, response.text


@pytest.mark.parametrize(
    "query, expected",
    [
        pytest.param("", codes.OK, id="the_defaults"),
        pytest.param("?limit=0", codes.OK, id="ask_for_no_rows"),
        pytest.param("?limit=5&offset=10", codes.OK, id="a_page_partway_in"),
        pytest.param("?limit=-1", REFUSED, id="a_negative_limit"),
        pytest.param("?offset=-1", REFUSED, id="a_negative_offset"),
        pytest.param("?limit=-1&offset=-1", REFUSED, id="both_negative"),
    ],
)
async def test_a_page_cannot_be_asked_for_backwards(
    client: AsyncClient, default_user_headers, default_superuser: User, query, expected
):
    """Postgres refuses a negative LIMIT or OFFSET itself.

    Without the bound the error surfaces as a 500 from inside the driver,
    which tells the caller nothing and logs as a server fault rather than a
    bad request. The empty-query case is here so the test cannot pass by the
    endpoint being broken for every caller.
    """
    response = await client.get(
        f"/machines{query}", headers=default_user_headers
    )

    assert response.status_code == expected, response.text
