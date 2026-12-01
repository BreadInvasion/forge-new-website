"""
Put here any Python code that must be runned before application startup.
It is included in `init.sh` script.

By default `main` create a superuser if not exists
"""

import asyncio
import logging
from pydantic import SecretStr

from sqlalchemy import select
from tenacity import after_log, before_log, retry, stop_after_attempt, wait_fixed

from core import security
from core.session import async_session
from models.role import Role
from models.state import State
from models.user import User
from schemas.enums import GenderStatsType, PronounType, Permissions


async def main() -> None:
    print("Start initial data")
    async with async_session() as session:
        superuser_role = await session.scalar(
            select(Role).where(Role.name == "Super Admin")
        )

        if not superuser_role:
            superuser_role = Role(
                name="Super Admin",
                permissions=[Permissions.IS_SUPERUSER],
                inverse_permissions=[],
                display_role=False,
                priority=10000,
            )

            session.add(superuser_role)
            await session.commit()
            await session.refresh(superuser_role)

            print("Superuser role was created")
        else:
            print("Superuser role already exists in database")

        member_role = await session.scalar(select(Role).where(Role.name == "Member"))
        MACHINE_USAGE_MINIMUM = [Permissions.CAN_USE_MACHINES, Permissions.CAN_SEE_MACHINES, Permissions.CAN_SEE_RESOURCE_SLOTS, Permissions.CAN_SEE_RESOURCES, Permissions.CAN_SEE_SEMESTERS]

        if not member_role:
            member_role = Role(
                name="Member",
                permissions=MACHINE_USAGE_MINIMUM,
                inverse_permissions=[],
                display_role=True,
                priority=0,
            )

            session.add(member_role)
            await session.commit()
            await session.refresh(member_role)

            print("Member role was created")
        else:
            print("Member role already exists in database")

        user = await session.scalar(select(User).where(User.RCSID == "haddlg"))

        if not user:

            new_superuser = User(
                RCSID="haddlg",
                RIN="662012578",
                first_name="Gwen",
                last_name="Haddleton",
                major="Computer Science",
                gender_identity=GenderStatsType.FEMALE,
                pronouns=PronounType.SHE_HER,
                hashed_password=security.get_password_hash(SecretStr("12345")),
                roles=[superuser_role],
                is_rpi_staff=False,
                is_graduating=False,
                is_email_verified=True,
                checked_graduating=None,
            )

            session.add(new_superuser)
            await session.commit()
            print("Superuser was created")
        else:
            print("Superuser already exists in database")

        user = await session.scalar(select(User).where(User.RCSID == "byrnet2"))

        if not user:

            new_superuser = User(
                RCSID="byrnet2",
                RIN="662029936",
                first_name="Thomas",
                last_name="Byrne",
                major="Computer Science",
                gender_identity=GenderStatsType.MALE,
                pronouns=PronounType.HE_HIM,
                hashed_password=security.get_password_hash(SecretStr("password")),
                roles=[superuser_role],
                is_rpi_staff=False,
                is_graduating=False,
                is_email_verified=True,
                checked_graduating=None,
            )

            session.add(new_superuser)
            await session.commit()
            print("Thomas Superuser was created")
        else:
            print("Thomas Superuser already exists in database")

        user = await session.scalar(select(User).where(User.RCSID == "khusix"))

        if not user:

            new_superuser = User(
                RCSID="khusix",
                RIN="662000000",
                first_name="Xenia",
                last_name="Khusid",
                major="Computer Science",
                gender_identity=GenderStatsType.FEMALE,
                pronouns=PronounType.SHE_HER,
                hashed_password=security.get_password_hash(SecretStr("abcde")),
                roles=[superuser_role],
                is_rpi_staff=False,
                is_graduating=False,
                is_email_verified=True,
                checked_graduating=None,
            )

            session.add(new_superuser)
            await session.commit()
            print("Xenia Superuser was created")
        else:
            print("Xenia Superuser already exists in database")

        state = await session.scalar(select(State))
        if not state:
            new_state = State()
            session.add(new_state)
            await session.commit()

        print("Initial data created")


if __name__ == "__main__":
    asyncio.run(main())
