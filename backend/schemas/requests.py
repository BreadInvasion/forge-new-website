from decimal import Decimal
from typing import Annotated, List, Optional
from pydantic import UUID4, AfterValidator, BaseModel, EmailStr, Field, SecretStr, BeforeValidator

from .enums import GenderStatsType, Permissions, PronounType, SemesterType, TokenType


def check_RIN(RIN: str) -> str:
    assert RIN.isnumeric()
    assert len(RIN) == 9
    return RIN

RIN = Annotated[str, AfterValidator(check_RIN)]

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


class UserEditRequest(BaseRequest):
    is_rpi_staff: Optional[bool]

    RCSID: Optional[str]
    RIN: Optional[RIN]

    first_name: Optional[str]
    last_name: Optional[str]

    major: Optional[str]
    gender_identity: Optional[GenderStatsType]

    pronouns: Optional[PronounType]

    is_graduating: Optional[bool]

class UserSelfEditRequest(BaseRequest):
    first_name: Optional[str]
    last_name: Optional[str]

    major: Optional[str]
    gender_identity: Optional[GenderStatsType]

    pronouns: Optional[PronounType]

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
    amount: Decimal
    is_own_material: bool


class MachineUsageRequest(BaseRequest):
    # Map resource slot id to resource usage quantity details
    resource_usages: dict[UUID4, ResourceUsage]
    duration_seconds: int
    as_org_id: Optional[UUID4] = None
    is_reprint: bool = False


class MachineGetTypeRequest(BaseRequest):
    machine_id: UUID4


class MachineUsageResource(BaseModel):
    slot_id: UUID4  # The slot being filled by this resource choice
    resource_id: UUID4  # The resource chosen to fill the slot
    quantity: Decimal  # The amount of the resource being used (in whatever the chosen resource's units are)
    is_own_resource: bool  # The resource being used belongs to the user


class MachineUseRequest(BaseRequest):
    machine_id: UUID4

    duration: int  # Duration in minutes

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
    cost: Decimal = Field(max_digits=10, decimal_places=5)


class ResourceGetRequest(BaseRequest):
    resource_id: UUID4


class ResourceEditRequest(BaseRequest):
    name: str
    units: str
    cost: Decimal = Field(max_digits=10, decimal_places=5)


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
    cost_per_hour: Decimal = Field(max_digits=10, decimal_places=5)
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
    cost_per_hour: Decimal = Field(max_digits=10, decimal_places=5)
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

    priority: int


class RoleGetRequest(BaseRequest):
    role_id: UUID4


class RoleEditRequest(BaseRequest):
    role_id: UUID4

    name: str

    permissions: List[Permissions]
    inverse_permissions: List[Permissions]

    display_role: bool

    priority: int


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