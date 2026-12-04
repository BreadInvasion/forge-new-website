from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException

from models.resource_slot import ResourceSlot
from models.resource_usage_quantity import ResourceUsageQuantity
from schemas.requests import ResourceUsage


def price_resources(
    slots: list[ResourceSlot], resources: dict[UUID, ResourceUsage],
) -> tuple[list[ResourceUsageQuantity], Decimal]:
    slots_by_id = {slot.id: slot for slot in slots}
    if not {slot.id for slot in slots if not slot.allow_empty} <= resources.keys():
        raise HTTPException(400, "One or more required resource slots not populated")
    if not resources.keys() <= slots_by_id.keys():
        raise HTTPException(400, "One or more provided resource slots not found")

    lines = []
    cost = Decimal(0)
    for slot_id, usage in resources.items():
        slot = slots_by_id[slot_id]
        resource = next((item for item in slot.valid_resources if item.id == usage.resource_id), None)
        if resource is None:
            raise HTTPException(400, f"Resource ID {usage.resource_id} not found")
        if usage.is_own_material and not slot.allow_own_material:
            raise HTTPException(400, f"Resource Slot {slot_id} is marked as own material but cannot be")

        lines.append(ResourceUsageQuantity(
            resource=resource, is_own_material=usage.is_own_material,
            amount=usage.amount, cpu_at_usage=resource.cost,
        ))
        if not usage.is_own_material:
            cost += usage.amount * resource.cost
    return lines, cost
