package graph

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// DriveItem is the part of Graph's driveItem the daemon uses.
type DriveItem struct {
	ID                   string          `json:"id"`
	Name                 string          `json:"name"`
	ETag                 string          `json:"eTag"`
	CTag                 string          `json:"cTag"` // changes with the content only (not on rename / move)
	Size                 int64           `json:"size"`
	LastModifiedDateTime time.Time       `json:"lastModifiedDateTime"`
	FileSystemInfo       *FileSystemInfo `json:"fileSystemInfo,omitempty"`
	ParentReference      *ItemReference  `json:"parentReference,omitempty"`
	File                 *FileFacet      `json:"file,omitempty"`
	Folder               *FolderFacet    `json:"folder,omitempty"`
	Root                 *struct{}       `json:"root,omitempty"`
	Deleted              *struct {
		State string `json:"state"`
	} `json:"deleted,omitempty"`
	RemoteItem *DriveItem `json:"remoteItem,omitempty"` // a folder shared with the user, added to their drive
	Package    *struct {
		Type string `json:"type"` // "oneNote"
	} `json:"package,omitempty"`
	Malware *struct{} `json:"malware,omitempty"`
}

// FileSystemInfo carries the times the client set (the user's mtime).
type FileSystemInfo struct {
	CreatedDateTime      time.Time `json:"createdDateTime"`
	LastModifiedDateTime time.Time `json:"lastModifiedDateTime"`
}

// ItemReference points at an item's parent.
type ItemReference struct {
	DriveID string `json:"driveId"`
	ID      string `json:"id"`
	Path    string `json:"path,omitempty"`
}

// FileFacet: the item is a file.
type FileFacet struct {
	MimeType string `json:"mimeType,omitempty"`
	Hashes   *struct {
		QuickXorHash string `json:"quickXorHash,omitempty"`
		SHA1Hash     string `json:"sha1Hash,omitempty"`
		SHA256Hash   string `json:"sha256Hash,omitempty"`
	} `json:"hashes,omitempty"`
}

// FolderFacet: the item is a folder.
type FolderFacet struct {
	ChildCount int `json:"childCount"`
}

// ModTime is the user's modification time: fileSystemInfo when present, else the server's.
func (it *DriveItem) ModTime() time.Time {
	if it.FileSystemInfo != nil && !it.FileSystemInfo.LastModifiedDateTime.IsZero() {
		return it.FileSystemInfo.LastModifiedDateTime
	}
	return it.LastModifiedDateTime
}

// QuickXorHash returns the file's hash, "" when Graph gave none.
func (it *DriveItem) QuickXorHash() string {
	if it.File == nil || it.File.Hashes == nil {
		return ""
	}
	return it.File.Hashes.QuickXorHash
}

// DeltaPage is one page of /delta: either NextLink (more pages) or DeltaLink (done; keep it for next time).
type DeltaPage struct {
	Value     []DriveItem `json:"value"`
	NextLink  string      `json:"@odata.nextLink"`
	DeltaLink string      `json:"@odata.deltaLink"`
}

// RootDeltaURL starts a full enumeration of the user's own drive.
const RootDeltaURL = "/me/drive/root/delta"

// SharedDeltaURL starts a full enumeration of a folder another drive shared with the user.
func SharedDeltaURL(driveID, itemID string) string {
	return "/drives/" + url.PathEscape(driveID) + "/items/" + url.PathEscape(itemID) + "/delta"
}

// ContentURL is a file's content; Graph answers 302 to a pre-authenticated download URL on another host
// (http.Client follows it without the Authorization header), which honours Range.
func ContentURL(driveID, itemID string) string {
	return "/drives/" + url.PathEscape(driveID) + "/items/" + url.PathEscape(itemID) + "/content"
}

// Delta fetches one page of a delta enumeration (a start URL, a nextLink or a deltaLink). The Prefer header
// makes Personal accounts report folders shared with the user ("Add to my OneDrive") as remoteItem entries.
// A 410 comes back as an *APIError with Status 410: the caller enumerates again from the start.
func (c *Client) Delta(ctx context.Context, link string) (*DeltaPage, error) {
	resp, err := c.Do(ctx, &Request{Method: http.MethodGet, URL: link, Header: http.Header{
		"Accept": {"application/json"}, "Prefer": {"Include-Feature=AddToOneDrive"},
	}})
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var p DeltaPage
	if err := json.NewDecoder(resp.Body).Decode(&p); err != nil {
		return nil, fmt.Errorf("graph: decode delta page: %w", err)
	}
	if p.NextLink == "" && p.DeltaLink == "" {
		return nil, fmt.Errorf("graph: delta page without nextLink or deltaLink")
	}
	return &p, nil
}

// NormalizeDriveID: Personal drive IDs come in mixed case and sometimes with the leading zero dropped (15
// hex digits); one drive, one key — lower case, padded to 16.
func NormalizeDriveID(id string) string {
	id = strings.ToLower(strings.TrimSpace(id))
	if n := len(id); n > 0 && n < 16 && isHex(id) {
		id = strings.Repeat("0", 16-n) + id
	}
	return id
}

// NormalizeItemID: Personal item IDs are "<driveId>!<number>"; the drive part gets NormalizeDriveID.
func NormalizeItemID(id string) string {
	id = strings.TrimSpace(id)
	if d, rest, ok := strings.Cut(id, "!"); ok {
		return NormalizeDriveID(d) + "!" + strings.ToLower(rest)
	}
	return strings.ToLower(id)
}

func isHex(s string) bool {
	for _, r := range s {
		if !(r >= '0' && r <= '9' || r >= 'a' && r <= 'f') {
			return false
		}
	}
	return true
}
