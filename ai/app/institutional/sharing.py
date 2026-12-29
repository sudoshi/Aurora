"""Guard for text that would become visible to other users."""

from __future__ import annotations


class SharingNotApproved(RuntimeError):
    """The text has not been approved for the shared knowledge base."""


def require_sharing_approval(approved: bool, item: str) -> None:
    """Refuse by default: users' text can identify patients, and no filter proves it does not."""
    if approved is not True:
        raise SharingNotApproved(
            f"{item} was not stored: a person must approve it for sharing first"
        )
