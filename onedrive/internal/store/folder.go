package store

import (
	"database/sql"
	"errors"
)

type FolderSum struct{ Files, NotHere, Changing, Conflicts bool }

const below = `WITH RECURSIVE sub(d, i) AS (
	SELECT ?, ?
	UNION ALL
	SELECT CASE WHEN c.remote_id != '' THEN c.remote_drive ELSE c.drive_id END,
	       CASE WHEN c.remote_id != '' THEN c.remote_id ELSE c.id END
	FROM sub JOIN items c ON c.parent_drive = sub.d AND c.parent_id = sub.i
	WHERE c.dir = 1 AND c.local_deleted = 0)
	SELECT 1 FROM sub CROSS JOIN items c ON c.parent_drive = sub.d AND c.parent_id = sub.i
	WHERE c.dir = 0 AND c.local_deleted = 0`

const above = `WITH RECURSIVE up(d, i, ch, cf) AS (
	SELECT parent_drive, parent_id, dirty OR orphan, conflict FROM items
	WHERE (dirty = 1 OR orphan = 1 OR conflict = 1) AND dir = 0 AND local_deleted = 0
	UNION
	SELECT p.parent_drive, p.parent_id, up.ch, up.cf FROM up JOIN items p ON p.drive_id = up.d AND p.id = up.i
	WHERE p.local_deleted = 0 AND p.remote_id = ''
	UNION
	SELECT p.parent_drive, p.parent_id, up.ch, up.cf FROM up JOIN items p ON p.remote_drive = up.d AND p.remote_id = up.i
	WHERE p.local_deleted = 0 AND p.remote_id != '')
	SELECT coalesce(max(ch), 0), coalesce(max(cf), 0) FROM up WHERE d = ? AND i = ?`

func (t *Tx) any(query string, args ...any) (bool, error) {
	var one int
	err := t.tx.QueryRowContext(t.ctx, query+" LIMIT 1", args...).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (t *Tx) FolderState(driveID, id string) (FolderSum, error) {
	var f FolderSum
	it, err := t.Get(driveID, id)
	if err != nil || it == nil {
		return f, err
	}
	if it.RemoteID != "" {
		driveID, id = it.RemoteDrive, it.RemoteID
	}
	if err = t.tx.QueryRowContext(t.ctx, above, driveID, id).Scan(&f.Changing, &f.Conflicts); err != nil {
		return f, err
	}
	if f.NotHere, err = t.any(below+" AND c.content != 'available'", driveID, id); err != nil || f.NotHere {
		f.Files = f.NotHere
		return f, err
	}
	f.Files, err = t.any(below, driveID, id)
	return f, err
}
