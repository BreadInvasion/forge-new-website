from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from models.machine import Machine
from models.machine_group import MachineGroup
from models.machine_type import MachineType


async def test_public_status_includes_machines_without_a_group(
    client: AsyncClient, session: AsyncSession
):
    machine_type = MachineType(name="Test printer")
    group = MachineGroup(name="Print lab")
    session.add_all([
        Machine(name="Standalone printer", type=machine_type),
        Machine(name="Grouped printer", type=machine_type, group=group),
        Machine(name="Disabled printer", type=machine_type, disabled=True),
    ])
    await session.commit()

    response = await client.get("/machinestatus")

    assert response.status_code == 200, response.text
    data = response.json()
    assert [machine["name"] for machine in data["loners"]] == ["Standalone printer"]
    assert data["loners"][0]["group_id"] is None
    assert [item["name"] for item in data["groups"]] == ["Print lab"]
    assert [machine["name"] for machine in data["groups"][0]["machines"]] == ["Grouped printer"]
    assert data["groups"][0]["machines"][0]["group_id"] == str(group.id)
