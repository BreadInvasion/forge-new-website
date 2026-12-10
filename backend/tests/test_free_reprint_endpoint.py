"""The free reprint rule as a member actually meets it, over HTTP.

test_free_reprint.py calls the rule directly. This file goes through the
endpoints instead, so it covers the wiring the rule depends on and nothing
else proves: that a limit set on a machine type survives the create request,
that the usage form is told what the type offers, that a free reprint comes
back costing nothing, and that a charged one comes back with its reason.

The bounds on a usage submission are checked here too, for the same reason:
this is where the scaffolding for a real POST /use already lives.
"""

import asyncio
from decimal import Decimal
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient, codes
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.routes import volunteer_actions
from models import User
from models.machine import Machine
from models.machine_usage import MachineUsage
from models.machine_group import MachineGroup
from models.resource import Resource
from models.resource_slot import ResourceSlot
from models.resource_usage_quantity import ResourceUsageQuantity
from models.semester import Semester
from models.state import State
from schemas.enums import SemesterType

LIMIT = Decimal("100")


@pytest.fixture(autouse=True)
def no_failure_email(monkeypatch):
    """Keep the failure email off the wire.

    POST /fail notifies the member through Azure Communication Services, and
    the dev settings carry a working connection string -- so without this the
    suite really tries to email {RCSID}@rpi.edu, and these tests pass or fail
    on whether that send happens to go through. Neither belongs in a test run.
    The endpoint records the failure before it sends, so stubbing the send
    leaves everything these tests are about untouched.
    """

    async def sent(*args, **kwargs):
        return None

    monkeypatch.setattr(volunteer_actions, "send_failure_email", sent)


@pytest_asyncio.fixture
async def forge_over_http(
    session: AsyncSession, default_superuser: User
) -> dict[str, str]:
    """A resource, a slot and an active semester: what a usage needs to exist.

    The machine type and machine are not made here. They are made through
    their own endpoints in the test, because carrying the limit through the
    create request is part of what is being checked.
    """
    resource = Resource(name="PLA", units="g", cost=Decimal("0.05"))
    slot = ResourceSlot(
        db_name="filament",
        display_name="Filament",
        valid_resources=[resource],
        allow_own_material=True,
        allow_empty=False,
    )
    semester = Semester(semester_type=SemesterType.FALL, calendar_year=2026)
    # /machines/new resolves group_id and refuses the create when it finds
    # nothing, so a machine cannot be made without a group.
    group = MachineGroup(name="Printers")
    session.add_all([resource, slot, semester, group])
    await session.commit()

    state = await session.scalar(select(State))
    if state is None:
        state = State()
        session.add(state)
    state.active_semester_id = semester.id
    await session.commit()

    return {
        "resource_id": str(resource.id),
        "slot_id": str(slot.id),
        "group_id": str(group.id),
    }


async def make_machine(
    client: AsyncClient, headers, forge: dict[str, str], limit, *, manual_hourly=False
) -> str:
    """Create a type offering `limit`, and a machine of it. Returns machine id."""
    created_type = await client.post(
        "/machinetypes/new",
        headers=headers,
        json={
            "name": "Prusa MK4",
            "resource_slot_ids": [forge["slot_id"]],
            "cost_per_hour": "18" if manual_hourly else "0",
            "manual_hourly": manual_hourly,
            "free_reprint_limit": None if limit is None else str(limit),
        },
    )
    assert created_type.status_code == codes.OK, created_type.text
    type_id = created_type.json()["id"]

    created_machine = await client.post(
        "/machines/new",
        headers=headers,
        json={
            "name": "Apollo",
            "group_id": forge["group_id"],
            "type_id": type_id,
        },
    )
    assert created_machine.status_code == codes.OK, created_machine.text
    return created_machine.json()["id"]


async def log_usage(
    client: AsyncClient, headers, machine_id, slot_id, resource_id, amount, **extra
):
    return await client.post(
        f"/use/{machine_id}",
        headers=headers,
        json={
            "resource_usages": {
                slot_id: {
                    "resource_id": resource_id,
                    "amount": str(amount),
                    "is_own_material": False,
                }
            },
            "duration_seconds": 60,
            **extra,
        },
    )


async def preview_usage(
    client: AsyncClient, headers, machine_id, slot_id, resource_id, amount, **extra
):
    """What log_usage would come to, asked of /preview instead."""
    return await client.post(
        f"/use/{machine_id}/preview",
        headers=headers,
        json={
            "resource_usages": {
                slot_id: {
                    "resource_id": resource_id,
                    "amount": str(amount),
                    "is_own_material": False,
                }
            },
            "duration_seconds": 60,
            **extra,
        },
    )


async def fail_and_clear(client: AsyncClient, headers, machine_id):
    """What a volunteer does: mark the print failed, then free the machine."""
    failed = await client.post(
        "/fail",
        headers=headers,
        json={
            "machine_id": machine_id,
            "error_message": "spaghetti",
            "noticeable_fault": "layer shift",
            "percentage": "40",
        },
    )
    assert failed.status_code == codes.OK, failed.text
    cleared = await client.post(f"/clear/{machine_id}", headers=headers)
    assert cleared.status_code == codes.OK, cleared.text


async def test_the_usage_form_is_told_what_the_type_offers(
    client: AsyncClient, default_user_headers, forge_over_http
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    schema = await client.get(f"/use/{machine_id}/schema", headers=default_user_headers)

    assert schema.status_code == codes.OK, schema.text
    body = schema.json()
    assert Decimal(str(body["free_reprint_limit"])) == LIMIT
    assert body["free_reprint_units"] == "g"
    # The form prints this figure, so it has to be the one the rule applies.
    assert Decimal(str(body["free_reprint_tolerance"])) == Decimal("10")


async def test_a_type_with_no_limit_says_so_on_the_form(
    client: AsyncClient, default_user_headers, forge_over_http
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, None)

    schema = await client.get(f"/use/{machine_id}/schema", headers=default_user_headers)

    assert schema.status_code == codes.OK, schema.text
    assert schema.json()["free_reprint_limit"] is None


async def test_a_matching_reprint_costs_nothing(
    client: AsyncClient, default_user_headers, forge_over_http
):
    slot_id, resource_id = forge_over_http["slot_id"], forge_over_http["resource_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    first = await log_usage(
        client, default_user_headers, machine_id, slot_id, resource_id, 50
    )
    assert first.status_code == codes.OK, first.text
    assert Decimal(str(first.json()["cost"])) > 0

    await fail_and_clear(client, default_user_headers, machine_id)

    reprint = await log_usage(
        client,
        default_user_headers,
        machine_id,
        slot_id,
        resource_id,
        50,
        is_reprint=True,
    )

    assert reprint.status_code == codes.OK, reprint.text
    body = reprint.json()
    assert body["free_reprint"] is True
    assert Decimal(str(body["cost"])) == 0
    assert body["reprint_note"] is None

    history = await client.get("/usages/me", headers=default_user_headers)
    assert history.status_code == codes.OK, history.text
    failed_usage, free_usage = history.json()
    assert failed_usage["semester"] == free_usage["semester"] == "Fall 2026"
    assert failed_usage["failed_at"] is not None
    assert free_usage["is_reprint"] is True

    current = await client.get("/usages/current/me", headers=default_user_headers)
    assert current.status_code == codes.OK, current.text
    assert current.json() == [free_usage]


async def test_a_reprint_of_the_wrong_size_is_charged_with_its_reason(
    client: AsyncClient, default_user_headers, forge_over_http
):
    slot_id, resource_id = forge_over_http["slot_id"], forge_over_http["resource_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    assert (
        await log_usage(
            client, default_user_headers, machine_id, slot_id, resource_id, 50
        )
    ).status_code == codes.OK
    await fail_and_clear(client, default_user_headers, machine_id)

    reprint = await log_usage(
        client,
        default_user_headers,
        machine_id,
        slot_id,
        resource_id,
        80,
        is_reprint=True,
    )

    assert reprint.status_code == codes.OK, reprint.text
    body = reprint.json()
    assert body["free_reprint"] is False
    assert Decimal(str(body["cost"])) > 0
    # Charged, but not silently: the note carries both numbers.
    assert "within 10.0g" in body["reprint_note"]
    assert "50.0g" in body["reprint_note"]
    assert "80.0g" in body["reprint_note"]


async def test_a_reprint_with_nothing_failed_is_charged(
    client: AsyncClient, default_user_headers, forge_over_http
):
    slot_id, resource_id = forge_over_http["slot_id"], forge_over_http["resource_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    reprint = await log_usage(
        client,
        default_user_headers,
        machine_id,
        slot_id,
        resource_id,
        50,
        is_reprint=True,
    )

    assert reprint.status_code == codes.OK, reprint.text
    body = reprint.json()
    assert body["free_reprint"] is False
    assert "no failed print left to claim" in body["reprint_note"]


async def test_the_limit_can_be_edited_on_the_type(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession
):
    slot_id = forge_over_http["slot_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    machine = await session.scalar(
        select(Machine).where(Machine.id == machine_id)
    )
    assert machine is not None

    edited = await client.post(
        f"/machinetypes/{machine.type_id}",
        headers=default_user_headers,
        json={
            "name": "Prusa MK4",
            "resource_slot_ids": [slot_id],
            "cost_per_hour": "0",
            "free_reprint_limit": "250",
        },
    )

    assert edited.status_code == codes.OK, edited.text
    schema = await client.get(f"/use/{machine_id}/schema", headers=default_user_headers)
    assert Decimal(str(schema.json()["free_reprint_limit"])) == Decimal("250")


async def test_editing_a_type_must_state_the_limit(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession
):
    """Leaving the limit out of an edit is refused, not taken as "no reprint".

    This endpoint replaces the type, so a request that omits a field would
    have that field assigned whatever the request defaults to -- here, wiping
    the free reprint for every machine of the type, from a request whose
    author was only renaming it. Every other field on the request is already
    required, so this one is too.
    """
    slot_id = forge_over_http["slot_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    machine = await session.scalar(select(Machine).where(Machine.id == machine_id))
    assert machine is not None

    edited = await client.post(
        f"/machinetypes/{machine.type_id}",
        headers=default_user_headers,
        json={
            "name": "Prusa MK4 (renamed)",
            "resource_slot_ids": [slot_id],
            "cost_per_hour": "0",
        },
    )

    assert edited.status_code == codes.UNPROCESSABLE_ENTITY, edited.text
    # Refused outright, so the rename did not land either.
    schema = await client.get(f"/use/{machine_id}/schema", headers=default_user_headers)
    assert Decimal(str(schema.json()["free_reprint_limit"])) == LIMIT


async def test_editing_a_type_can_still_clear_the_limit(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession
):
    """Saying null explicitly is how the unticked box takes the reprint away."""
    slot_id = forge_over_http["slot_id"]
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    machine = await session.scalar(select(Machine).where(Machine.id == machine_id))
    assert machine is not None

    edited = await client.post(
        f"/machinetypes/{machine.type_id}",
        headers=default_user_headers,
        json={
            "name": "Prusa MK4",
            "resource_slot_ids": [slot_id],
            "cost_per_hour": "0",
            "free_reprint_limit": None,
        },
    )

    assert edited.status_code == codes.OK, edited.text
    schema = await client.get(f"/use/{machine_id}/schema", headers=default_user_headers)
    assert schema.json()["free_reprint_limit"] is None


# --- What a usage submission is allowed to say -------------------------------
#
# The cost of a usage is the booked duration times an hourly rate, plus the
# material amounts times their unit costs, and a semester balance is a SUM
# over those costs. So these are not shape checks: a value that gets past
# them lands in what a member owes.


@pytest.mark.parametrize(
    "duration",
    [
        pytest.param(-3600, id="an_hour_of_credit"),
        pytest.param(-1, id="the_smallest_negative"),
        pytest.param(0, id="no_time_at_all"),
        pytest.param(604_801, id="a_second_over_a_week"),
    ],
)
async def test_an_impossible_duration_is_refused(
    client: AsyncClient, default_user_headers, forge_over_http, duration
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    response = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
        duration_seconds=duration,
    )

    assert response.status_code == codes.UNPROCESSABLE_ENTITY, response.text


async def test_a_week_long_print_is_allowed(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """The ceiling is a ceiling, not a limit one second below it.

    Seven days exactly has to go through, or the bound is quietly stricter
    than the number it states.
    """
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    response = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
        duration_seconds=604_800,
    )

    assert response.status_code == codes.OK, response.text


async def test_a_negative_material_amount_is_refused(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """The same hole by another door: amount is priced and added to the total."""
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    response = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("-500"),
    )

    assert response.status_code == codes.UNPROCESSABLE_ENTITY, response.text


async def test_using_none_of_a_resource_is_still_allowed(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """Zero is not the thing being refused -- a slot can consume nothing."""
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    response = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("0"),
    )

    assert response.status_code == codes.OK, response.text


async def test_a_refused_usage_bills_nothing_and_takes_no_machine(
    client: AsyncClient,
    default_user_headers,
    forge_over_http,
    session: AsyncSession,
):
    """The point of the bound, rather than the status code it answers with.

    A refusal has to happen before anything is written: no usage row to sum
    into the member's balance, and the machine still free for whoever wants
    it. Checked for the negative duration because that is the value that
    would have produced a credit.
    """
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    refused = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
        duration_seconds=-36_000,
    )
    assert refused.status_code == codes.UNPROCESSABLE_ENTITY, refused.text

    usages = (
        await session.scalars(
            select(MachineUsage).where(MachineUsage.machine_id == machine_id)
        )
    ).all()
    assert usages == []

    still_free = await session.scalar(
        select(Machine.active_usage_id)
        .where(Machine.id == machine_id)
        .execution_options(populate_existing=True)
    )
    assert still_free is None


async def test_simultaneous_bookings_charge_for_only_one_usage(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    responses = await asyncio.gather(*(
        log_usage(
            client,
            default_user_headers,
            machine_id,
            forge_over_http["slot_id"],
            forge_over_http["resource_id"],
            Decimal("10"),
        )
        for _ in range(8)
    ))
    assert [response.status_code for response in responses].count(codes.OK) == 1
    conflicts = [response for response in responses if response.status_code == codes.CONFLICT]
    assert len(conflicts) == 7
    assert all(response.json()["detail"] == "Machine is in use" for response in conflicts)

    usage = (await session.scalars(
        select(MachineUsage).where(MachineUsage.machine_id == machine_id)
    )).one()
    assert usage.cost == Decimal("0.50")
    active_usage_id = await session.scalar(
        select(Machine.active_usage_id).where(Machine.id == machine_id)
    )
    assert active_usage_id == usage.id


async def test_member_usage_summary_and_history_pages(
    client: AsyncClient, default_user: User, default_user_headers, forge_over_http, session: AsyncSession
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    semester_id = await session.scalar(select(State.active_semester_id))
    session.add_all([
        MachineUsage(machine_id=machine_id, user_id=default_user.id, semester_id=semester_id,
                     duration_seconds=60, cost=Decimal("1"))
        for _ in range(6)
    ])
    session.add(MachineUsage(machine_id=machine_id, user_id=default_user.id,
                             duration_seconds=60, cost=Decimal("10")))
    await session.commit()

    summary = await client.get("/usages/me/summary", headers=default_user_headers)
    assert summary.status_code == 200, summary.text
    assert summary.json() == {
        "active_semester_id": str(semester_id),
        "semesters": [{"id": str(semester_id), "label": "Fall 2026"}],
        "has_unassigned": True,
        "spending": [{"machine": "Prusa MK4", "cost": 6}],
    }
    first_page = await client.get("/usages/me", headers=default_user_headers,
                                  params={"limit": 5, "semester_id": str(semester_id)})
    assert first_page.status_code == 200, first_page.text
    assert len(first_page.json()) == 5
    second_page = await client.get("/usages/me", headers=default_user_headers,
                                   params={"limit": 5, "offset": 5, "semester_id": str(semester_id)})
    assert len(second_page.json()) == 1
    unassigned = await client.get("/usages/me", headers=default_user_headers, params={"unassigned": True})
    assert len(unassigned.json()) == 1
    assert unassigned.json()[0]["semester"] is None


async def test_hourly_sessions_and_completed_logs_have_separate_effects(
    client: AsyncClient, default_user_headers, forge_over_http,
):
    headers = default_user_headers
    machine_id = await make_machine(client, headers, forge_over_http, None, manual_hourly=True)
    path = f"/use/{machine_id}/hourly"

    async def status():
        data = (await client.get("/machinestatus")).json()
        return data["groups"][0]["machines"][0]

    start = await client.post(f"{path}/start", headers=headers)
    assert start.status_code == 200, start.text
    session_id = start.json()["session_id"]
    assert (await client.post(f"{path}/start", headers=headers)).json()["session_id"] == session_id
    live = await status()
    assert (live["in_use"], live["hourly_session_id"], live["usage_duration"]) == (True, session_id, None)
    assert (await client.get("/usages/me", headers=headers)).json() == []
    assert (await client.get("/usages/current/me", headers=headers)).json()[0]["hourly_active"]

    previous = {"usage_id": str(uuid4()), "duration_seconds": 1200}
    response = await client.post(f"{path}/completed", headers=headers, json=previous)
    assert response.status_code == 200, response.text
    assert Decimal(response.json()["cost"]) == Decimal("6")
    assert (await client.post(f"{path}/completed", headers=headers, json=previous)).status_code == 200
    assert (await status())["hourly_session_id"] == session_id

    finish = {"usage_id": session_id, "duration_seconds": 2700}
    response = await client.post(f"{path}/finish", headers=headers, json=finish)
    assert response.status_code == 200, response.text
    assert Decimal(response.json()["cost"]) == Decimal("13.50")
    assert (await client.post(f"{path}/finish", headers=headers, json=finish)).status_code == 200
    assert not (await status())["in_use"]
    assert len((await client.get("/usages/me", headers=headers)).json()) == 2

    next_id = (await client.post(f"{path}/start", headers=headers)).json()["session_id"]
    wrong = await client.post(f"/clear/{machine_id}", headers=headers, params={"hourly_session_id": session_id})
    assert wrong.status_code == 409
    assert (await client.post("/clear-finished", headers=headers)).json() == []
    assert (await status())["hourly_session_id"] == next_id
    clear = await client.post(f"/clear/{machine_id}", headers=headers, params={"hourly_session_id": next_id})
    assert clear.status_code == 200, clear.text
    assert not (await status())["in_use"]
    assert len((await client.get("/usages/me", headers=headers)).json()) == 2


# --- Previewing a usage ------------------------------------------------------

async def test_open_material_sessions_charge_vinyl_and_ink_without_time(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession,
):
    headers = default_user_headers
    vinyl = Resource(name="Vinyl", units="in²", cost=Decimal("0.20"))
    ink = Resource(name="Ink", units="mL", cost=Decimal("0.75"))
    slots = [
        ResourceSlot(db_name="vinyl", display_name="Vinyl", valid_resources=[vinyl], allow_empty=False, allow_own_material=False),
        ResourceSlot(db_name="ink", display_name="Ink", valid_resources=[ink], allow_empty=True, allow_own_material=False),
    ]
    session.add_all(slots)
    await session.commit()
    one_slot = await client.post("/machinetypes/new", headers=headers, json={
        "name": "Sticker Printer", "resource_slot_ids": [str(slots[0].id)],
        "cost_per_hour": "0", "manual_materials": True,
    })
    assert one_slot.status_code == 422, one_slot.text
    type_response = await client.post("/machinetypes/new", headers=headers, json={
        "name": "Sticker Printer", "resource_slot_ids": [str(slot.id) for slot in slots],
        "cost_per_hour": "99", "manual_materials": True,
    })
    assert type_response.status_code == 200, type_response.text
    machine_response = await client.post("/machines/new", headers=headers, json={
        "name": "Sticker Printer", "type_id": type_response.json()["id"], "group_id": forge_over_http["group_id"],
    })
    assert machine_response.status_code == 200, machine_response.text
    machine_id = machine_response.json()["id"]
    path = f"/use/{machine_id}/hourly"
    schema = (await client.get(f"/use/{machine_id}/schema", headers=headers)).json()
    assert schema["manual_materials"] and not schema["manual_hourly"]

    live = await client.post(f"{path}/start", headers=headers)
    assert live.status_code == 200, live.text
    session_id = live.json()["session_id"]
    resources = {
        str(slots[0].id): {"resource_id": str(vinyl.id), "amount": "12.5", "is_own_material": False},
        str(slots[1].id): {"resource_id": str(ink.id), "amount": "4", "is_own_material": False},
    }
    bad = await client.post(f"{path}/finish", headers=headers, json={
        "usage_id": session_id, "duration_seconds": 3600, "resource_usages": resources,
    })
    assert bad.status_code == 422
    vinyl_only = {str(slots[0].id): resources[str(slots[0].id)]}
    zero_ink = {**resources, str(slots[1].id): {**resources[str(slots[1].id)], "amount": "0"}}
    for action, usage_id in (("finish", session_id), ("completed", str(uuid4()))):
        for invalid in (vinyl_only, zero_ink):
            rejected = await client.post(f"{path}/{action}", headers=headers, json={
                "usage_id": usage_id, "resource_usages": invalid,
            })
            assert rejected.status_code == 422, rejected.text
    assert (await client.get("/usages/me", headers=headers)).json() == []
    assert (await client.get(f"/use/{machine_id}/schema", headers=headers)).json()["hourly_session_id"] == session_id
    past = {"usage_id": str(uuid4()), "resource_usages": resources}
    response = await client.post(f"{path}/completed", headers=headers, json=past)
    assert response.status_code == 200, response.text
    assert Decimal(response.json()["cost"]) == Decimal("5.50")
    assert (await client.post(f"{path}/completed", headers=headers, json=past)).status_code == 200
    assert (await client.get(f"/use/{machine_id}/schema", headers=headers)).json()["hourly_session_id"] == session_id

    finish = {"usage_id": session_id, "resource_usages": resources}
    response = await client.post(f"{path}/finish", headers=headers, json=finish)
    assert response.status_code == 200, response.text
    assert Decimal(response.json()["cost"]) == Decimal("5.50")
    assert (await client.post(f"{path}/finish", headers=headers, json=finish)).status_code == 200
    assert not (await client.get(f"/use/{machine_id}/schema", headers=headers)).json()["hourly_occupied"]
    historical = (await client.get("/usages/me", headers=headers)).json()
    assert len(historical) == 2
    assert all(usage["duration"] == 0 for usage in historical)
    lines = (await session.scalars(
        select(ResourceUsageQuantity).where(ResourceUsageQuantity.machine_usage_id == session_id)
    )).all()
    assert {line.resource_id: line.amount for line in lines} == {vinyl.id: Decimal("12.5"), ink.id: Decimal(4)}
#
# The form asks what a submission would come to before making it, so a reprint
# that does not qualify can be explained instead of charged. The answer has to
# match what logging it would actually do, and asking must not itself cost the
# member anything -- not the machine, not a usage row, and above all not the
# failed print the reprint would have claimed.


async def test_a_preview_logs_nothing_and_takes_no_machine(
    client: AsyncClient, default_user_headers, forge_over_http, session: AsyncSession
):
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    quote = await preview_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("50"),
    )

    assert quote.status_code == codes.OK, quote.text
    usages = (
        await session.scalars(
            select(MachineUsage).where(MachineUsage.machine_id == machine_id)
        )
    ).all()
    assert usages == []
    still_free = await session.scalar(
        select(Machine.active_usage_id)
        .where(Machine.id == machine_id)
        .execution_options(populate_existing=True)
    )
    assert still_free is None


async def test_a_preview_says_why_a_reprint_would_be_charged(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """The size rule, previewed: a 50g failure does not cover a 10g reprint."""
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    first = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("50"),
    )
    assert first.status_code == codes.OK, first.text
    await fail_and_clear(client, default_user_headers, machine_id)

    quote = await preview_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
        is_reprint=True,
    )

    assert quote.status_code == codes.OK, quote.text
    body = quote.json()
    assert body["free_reprint"] is False
    assert "50.0g" in body["reprint_note"]
    # And it says what it says for the right reason: the failure is still
    # there to be claimed, so this is the size rule and not an empty pool.
    assert "unclaimed" in body["reprint_note"]


async def test_previewing_a_free_reprint_does_not_spend_the_failure(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """The one that would hurt most to get wrong.

    A preview that claimed the failure would answer "free" and then leave the
    real submission to be charged, having silently used up the thing it was
    reporting on. So: preview twice, then actually log it, and the free
    reprint must still be there at the end.
    """
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    first = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("50"),
    )
    assert first.status_code == codes.OK, first.text
    await fail_and_clear(client, default_user_headers, machine_id)

    for _ in range(2):
        quote = await preview_usage(
            client,
            default_user_headers,
            machine_id,
            forge_over_http["slot_id"],
            forge_over_http["resource_id"],
            Decimal("50"),
            is_reprint=True,
        )
        assert quote.status_code == codes.OK, quote.text
        assert quote.json()["free_reprint"] is True
        # Numerically, because a free reprint sets the cost to a plain zero
        # while a charged one carries Decimal places -- "0" and "0.00000" are
        # the same bill and the test should not care which spelling it gets.
        assert Decimal(quote.json()["cost"]) == 0

    logged = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("50"),
        is_reprint=True,
    )

    assert logged.status_code == codes.OK, logged.text
    assert logged.json()["free_reprint"] is True
    assert Decimal(logged.json()["cost"]) == 0


async def test_a_preview_refuses_what_a_submission_would_refuse(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """A machine already running something cannot be previewed onto either."""
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)
    running = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
    )
    assert running.status_code == codes.OK, running.text

    quote = await preview_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("10"),
    )

    assert quote.status_code == codes.CONFLICT, quote.text


async def test_a_preview_quotes_the_same_cost_that_gets_charged(
    client: AsyncClient, default_user_headers, forge_over_http
):
    """The whole point of sharing price_usage: the quote is the bill."""
    machine_id = await make_machine(client, default_user_headers, forge_over_http, LIMIT)

    quote = await preview_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("40"),
    )
    logged = await log_usage(
        client,
        default_user_headers,
        machine_id,
        forge_over_http["slot_id"],
        forge_over_http["resource_id"],
        Decimal("40"),
    )

    assert quote.status_code == codes.OK, quote.text
    assert logged.status_code == codes.OK, logged.text
    assert quote.json()["cost"] == logged.json()["cost"]
