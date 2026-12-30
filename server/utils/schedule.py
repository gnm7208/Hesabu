from calendar import monthrange
from datetime import UTC, date, datetime, timedelta


def periods_elapsed(start: datetime, end: datetime, frequency: str) -> int:
    """How many contribution periods (weekly/monthly) fall within [start, end], at least 1
    once `start` has passed. Shared by arrears and statement generation so both agree on
    what "one period" means for a given group's schedule.
    """
    if end < start:
        return 0
    if frequency == "weekly":
        return ((end - start).days // 7) + 1
    months = (end.year - start.year) * 12 + (end.month - start.month) + 1
    return max(months, 1)


def today_in_kenya() -> date:
    """The server runs on UTC, three hours behind. Between midnight and 3am a treasurer's
    "today" is still tomorrow there, and would be refused as a date in the future.
    """
    return (datetime.now(UTC) + timedelta(hours=3)).date()


def step_date(start: date, count: int, frequency: str) -> date:
    """The date `count` periods after `start`. The 31st becomes the last day of a short
    month, and comes back to the 31st after it, because every step counts from `start`.
    """
    if frequency == "weekly":
        return start + timedelta(weeks=count)
    months = start.year * 12 + start.month - 1 + count
    year, month = divmod(months, 12)
    return date(year, month + 1, min(start.day, monthrange(year, month + 1)[1]))
