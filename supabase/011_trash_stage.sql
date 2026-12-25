-- 26 Dec 2026, Rafay: a Trash column at the far right of the board. Run this file first, on its own: a new stage can only be used after it is saved.
alter type lead_stage add value if not exists 'trash';
