package store

type FolderSum struct{ Files, NotHere, Changing, Conflicts int }

func (t *Tx) FolderState(driveID, id string) (FolderSum, error) {
	var f FolderSum
	err := t.tx.QueryRowContext(t.ctx, `WITH RECURSIVE sub(d, i, dir, here, ch, cf) AS (
		SELECT CASE WHEN remote_id != '' THEN remote_drive ELSE drive_id END,
		       CASE WHEN remote_id != '' THEN remote_id ELSE id END, 1, 1, 0, 0
		FROM items WHERE drive_id = ? AND id = ?
		UNION ALL
		SELECT CASE WHEN c.remote_id != '' THEN c.remote_drive ELSE c.drive_id END,
		       CASE WHEN c.remote_id != '' THEN c.remote_id ELSE c.id END,
		       c.dir, c.content = 'available', c.dirty OR c.orphan, c.conflict
		FROM sub JOIN items c ON c.parent_drive = sub.d AND c.parent_id = sub.i
		WHERE sub.dir = 1 AND c.local_deleted = 0)
		SELECT count(*), coalesce(sum(NOT here), 0), coalesce(sum(ch), 0), coalesce(sum(cf), 0) FROM sub WHERE dir = 0`,
		driveID, id).Scan(&f.Files, &f.NotHere, &f.Changing, &f.Conflicts)
	return f, err
}
