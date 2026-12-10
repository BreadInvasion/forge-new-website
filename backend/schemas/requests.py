from decimal import Decimal
from typing import Annotated, List, Optional
from pydantic import UUID4, AfterValidator, BaseModel, ConfigDict, EmailStr, Field, SecretStr, BeforeValidator

from .enums import GenderStatsType, Permissions, PronounType, SemesterType, TokenType


def check_RIN(RIN: str) -> str:
    assert RIN.isnumeric()
    assert len(RIN) == 9
    return RIN

RIN = Annotated[str, AfterValidator(check_RIN)]
RinValue = RIN

# --- Numbers a request may carry --------------------------------------------
#
# Named types, because the same bound applies in several places and the reason
# for each is worth stating once. These all end up in money: a usage costs the
# booked duration times an hourly rate, plus each material amount times its
# unit price, and a member's semester_balance is a SUM over those costs,
# computed on read in several places. A negative anywhere along that chain is
# a credit nobody granted, so the door is where it is stopped.

# The longest usage recorded so far is around forty-two hours, so a seven-day
# ceiling refuses nonsense without refusing a genuinely long print. A duration
# also decides when a machine comes free -- a usage ends at time_started plus
# duration_seconds -- so an under-booked print both costs less than it should
# and invites someone to clear a machine that is still running.
BookedDuration = Annotated[int, Field(gt=0, le=604_800)]

# A price per unit of material, or per hour on a machine. Zero is allowed: a
# resource or a machine may genuinely be free to use.
Price = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=5)]

# How much material a usage consumed. Zero is allowed, because a slot its type
# marks allow_empty can be filled by a choice that consumes nothing. No
# ceiling: the units differ from resource to resource -- grams, sheets, each
# -- and no single number fits them all.
MaterialAmount = Annotated[Decimal, Field(ge=0)]

# Role priority orders roles against each other: the highest wins a permission
# conflict and names the role a member is shown as. Nothing treats a negative
# as meaningful and no role carries one.
RolePriority = Annotated[int, Field(ge=0)]

class BaseRequest(BaseModel):
    # may define additional fields or config shared across requests
    pass


class UserCreateRequest(BaseRequest):
    RCSID: str = Field(min_length=1, pattern=r"^[a-zA-Z0-9]+$")
    RIN: RIN

    first_name: str = Field(min_length=1)
    last_name: str = Field(min_length=1)

    major: str
    gender_identity: GenderStatsType

    pronouns: PronounType

    password: SecretStr

    is_graduating: bool


class UserSelfEditRequest(BaseRequest):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    first_name: Optional[str] = Field(default=None, min_length=1, max_length=64)
    last_name: Optional[str] = Field(default=None, min_length=1, max_length=64)
    major: Optional[str] = Field(default=None, max_length=64)
    gender_identity: Optional[GenderStatsType] = None
    pronouns: Optional[PronounType] = None


class UserEditRequest(UserSelfEditRequest):
    is_rpi_staff: Optional[bool] = None
    RCSID: Optional[str] = Field(default=None, min_length=1, max_length=32, pattern=r"^[a-zA-Z0-9]+$")
    RIN: Optional[RinValue] = None
    is_graduating: Optional[bool] = None

class UserUpdatePasswordRequest(BaseRequest):
    password: SecretStr


class UserChangeNameRequest(BaseRequest):
    first_name: str
    last_name: str


class UserChangePronounsRequest(BaseRequest):
    pronouns: PronounType
    gender_identity: GenderStatsType


class UserChangeMajorRequest(BaseRequest):
    major: str


class UserChangeRCSIDRequest(BaseRequest):
    target_RCSID: str
    new_RCSID: str


class UserChangeRINRequest(BaseRequest):
    target_RCSID: str
    new_RIN: RIN


class UserDeleteRequest(BaseRequest):
    target_RCSID: str


class UserUpdateGraduationRequest(BaseRequest):
    is_graduating: bool


class VerificationTokenRequest(BaseRequest):
    token_type: TokenType


class ResetPasswordTokenRequest(BaseRequest):
    token_type: TokenType
    rcsid: str


class ResetPasswordRequest(BaseRequest):
    rcsid: str
    new_password: SecretStr


class ResourceUsage(BaseModel):
    resource_id: UUID4
    amount: Decimal = Field(ge=0, max_digits=15, decimal_places=5)
    is_own_material: bool


class MachineUsageRequest(BaseRequest):
    # Map resource slot id to resource usage quantity details
    resource_usages: dict[UUID4, ResourceUsage]
    duration_seconds: BookedDuration
    as_org_id: Optional[UUID4] = None
    is_reprint: bool = False


class HourlyUsageRequest(BaseRequest):
    duration_seconds: BookedDuration | None = None
    usage_id: UUID4
    resource_usages: dict[UUID4, ResourceUsage] | None = None


class MachineGetTypeRequest(BaseRequest):
    machine_id: UUID4


class MachineUsageResource(BaseModel):
    slot_id: UUID4  # The slot being filled by this resource choice
    resource_id: UUID4  # The resource chosen to fill the slot
    quantity: MaterialAmount  # The amount of the resource being used (in whatever the chosen resource's units are)
    is_own_resource: bool  # The resource being used belongs to the user


class MachineUseRequest(BaseRequest):
    machine_id: UUID4

    duration: int = Field(gt=0)  # Duration in minutes

    resources: List[MachineUsageResource]

    is_for_class: bool
    is_reprint: bool


class MachineClearRequest(BaseRequest):
    machine_id: UUID4


class MachineFailRequest(BaseRequest):
    machine_id: UUID4
    error_message: str
    noticeable_fault: str
    # Optional: when a print is found past its expected finish time there is no
    # reliable way to know where it actually failed, so the volunteer may leave
    # this blank and the failure email then omits the percentage entirely.
    percentage: Decimal | None = Field(default=None, ge=0, le=100)


class ResourceCreateRequest(BaseRequest):
    name: str
    units: str
    cost: Price


class ResourceGetRequest(BaseRequest):
    resource_id: UUID4


class ResourceEditRequest(BaseRequest):
    name: str
    units: str
    cost: Price


class ResourceDeleteRequest(BaseRequest):
    resource_id: UUID4


class ResourceSlotCreateRequest(BaseRequest):
    db_name: str
    display_name: str
    resource_ids: List[UUID4]
    allow_own_material: bool
    allow_empty: bool


class ResourceSlotGetRequest(BaseRequest):
    resource_slot_id: UUID4


class ResourceSlotEditRequest(BaseRequest):
    db_name: str
    display_name: str
    resource_ids: List[UUID4]
    allow_own_material: bool
    allow_empty: bool


class ResourceSlotDeleteRequest(BaseRequest):
    resource_slot_id: UUID4


class MachineTypeEditRequest(BaseRequest):
    name: str
    resource_slot_ids: list[UUID4]
    cost_per_hour: Price
    manual_hourly: bool | None = None
    manual_materials: bool | None = None
    # How much material a free reprint on this kind of machine may use, in
    # the units of its own material. Null means this kind of machine offers no
    # free reprint, which is what the box being unticked sends.
    #
    # Required, unlike on the create request, and with no default: this
    # endpoint replaces the type rather than patching it, so every field here
    # is assigned whatever arrives. A default would make leaving this one out
    # silently wipe the limit for every machine of the type, while leaving out
    # any of the fields beside it is a 422. Stating it explicitly costs a
    # client nothing -- it is already sending name, slots and cost -- and
    # turns that one silent case into the same loud one.
    #
    # Annotated inside the Optional, not beside it: max_digits cannot be
    # applied to a union, only to the Decimal itself.
    free_reprint_limit: Optional[
        Annotated[Decimal, Field(gt=0, max_digits=15, decimal_places=5)]
    ]


class MachineCreateRequest(BaseRequest):
    name: str
    group_id: Optional[UUID4]
    type_id: UUID4


class MachineEditRequest(BaseRequest):
    name: str
    type_id: UUID4
    group_id: Optional[UUID4]
    maintenance_mode: bool
    disabled: bool


class MachineDeleteRequest(BaseRequest):
    machine_id: UUID4


class MachineGroupCreateRequest(BaseRequest):
    name: str
    machine_ids: list[UUID4]


class MachineGroupEditRequest(BaseRequest):
    name: str
    machine_ids: list[UUID4]


class MachineTypeCreateRequest(BaseRequest):
    name: str
    resource_slot_ids: list[UUID4]
    cost_per_hour: Price
    manual_hourly: bool = False
    manual_materials: bool = False
    # How much material a free reprint on this kind of machine may use, in
    # the units of its own material. Left out, or null, means this kind of
    # machine offers no free reprint, which is what the box being unticked
    # sends.
    # Annotated inside the Optional, not beside it: max_digits cannot be
    # applied to a union, only to the Decimal itself.
    free_reprint_limit: Optional[
        Annotated[Decimal, Field(gt=0, max_digits=15, decimal_places=5)]
    ] = None


class GetChargeSheetsRequest(BaseRequest):
    semester_id: UUID4


class SemesterCreateRequest(BaseRequest):
    semester_type: SemesterType
    calendar_year: int = Field(ge=2020, le=9999)


class SemesterEditRequest(BaseRequest):
    semester_type: SemesterType
    calendar_year: int = Field(ge=2020, le=9999)


class ActivateSemesterRequest(BaseRequest):
    semester_id: UUID4


class RoleCreateRequest(BaseRequest):
    name: str

    permissions: List[Permissions]
    inverse_permissions: List[Permissions]

    display_role: bool

    priority: RolePriority


class RoleGetRequest(BaseRequest):
    role_id: UUID4


class RoleEditRequest(BaseRequest):
    role_id: UUID4

    name: str

    permissions: List[Permissions]
    inverse_permissions: List[Permissions]

    display_role: bool

    priority: RolePriority


class RoleDeleteRequest(BaseRequest):
    role_id: UUID4


class UserAddRoleRequest(BaseRequest):
    user_id: UUID4
    role_id: UUID4
    should_have_role: bool


class OrgCreateRequest(BaseRequest):
    username: str
    name: str
    email: EmailStr
