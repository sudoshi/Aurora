"""One visible error for every optional store behind Abby's memory and knowledge."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy.exc import SQLAlchemyError


class StoreUnavailable(RuntimeError):
    """A store could not answer. Not the same as an empty answer."""


@contextmanager
def visible_failure(store: str) -> Iterator[None]:
    """Turn a database failure into ``StoreUnavailable``.

    The original error is not chained: SQLAlchemy puts the statement's parameters in
    its message, and here those are conversation or clinical text.
    """
    try:
        yield
    except (SQLAlchemyError, OSError) as exc:
        cause = getattr(exc, "orig", None) or exc
        raise StoreUnavailable(
            f"{store} is unavailable ({type(cause).__name__})"
        ) from None
