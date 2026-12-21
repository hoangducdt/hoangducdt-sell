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

type DriveItem struct {
	ID                   string          `json:"id"`
	Name                 string          `json:"name"`
	ETag                 string          `json:"eTag"`
	CTag                 string          `json:"cTag"`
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
	RemoteItem *DriveItem `json:"remoteItem,omitempty"`
	Package    *struct {
		Type string `json:"type"`
	} `json:"package,omitempty"`
	Malware *struct{} `json:"malware,omitempty"`
}

type FileSystemInfo struct {
	CreatedDateTime      time.Time `json:"createdDateTime"`
	LastModifiedDateTime time.Time `json:"lastModifiedDateTime"`
}

type ItemReference struct {
	DriveID string `json:"driveId"`
	ID      string `json:"id"`
	Path    string `json:"path,omitempty"`
}

type FileFacet struct {
	MimeType string `json:"mimeType,omitempty"`
	Hashes   *struct {
		QuickXorHash string `json:"quickXorHash,omitempty"`
		SHA1Hash     string `json:"sha1Hash,omitempty"`
		SHA256Hash   string `json:"sha256Hash,omitempty"`
	} `json:"hashes,omitempty"`
}

type FolderFacet struct {
	ChildCount int `json:"childCount"`
}

func (it *DriveItem) ModTime() time.Time {
	if it.FileSystemInfo != nil && !it.FileSystemInfo.LastModifiedDateTime.IsZero() {
		return it.FileSystemInfo.LastModifiedDateTime
	}
	return it.LastModifiedDateTime
}

func (it *DriveItem) QuickXorHash() string {
	if it.File == nil || it.File.Hashes == nil {
		return ""
	}
	return it.File.Hashes.QuickXorHash
}

type DeltaPage struct {
	Value     []DriveItem `json:"value"`
	NextLink  string      `json:"@odata.nextLink"`
	DeltaLink string      `json:"@odata.deltaLink"`
}

const RootDeltaURL = "/me/drive/root/delta"

func SharedDeltaURL(driveID, itemID string) string {
	return "/drives/" + url.PathEscape(driveID) + "/items/" + url.PathEscape(itemID) + "/delta"
}

func ContentURL(driveID, itemID string) string {
	return "/drives/" + url.PathEscape(driveID) + "/items/" + url.PathEscape(itemID) + "/content"
}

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

func NormalizeDriveID(id string) string {
	id = strings.ToLower(strings.TrimSpace(id))
	if n := len(id); n > 0 && n < 16 && isHex(id) {
		id = strings.Repeat("0", 16-n) + id
	}
	return id
}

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
