// Author: yunnuo <ymz@ebox.vip>
// Description: Private file use cases, immutable location targets, staged uploads and expiring access.
package files

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/yunnuo/unicore/internal/blob"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/contracts"
)

func id() string {
	var b [24]byte
	if _, e := rand.Read(b[:]); e != nil {
		panic(e)
	}
	return hex.EncodeToString(b[:])
}
func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}
func (s *Service) policy(ctx context.Context, key string, def int) int {
	v, e := s.Settings.Value(ctx, "storage."+key)
	if e != nil {
		return def
	}
	n, e := strconv.Atoi(v)
	if e != nil {
		return def
	}
	return n
}
func (s *Service) active(ctx context.Context) (string, error) {
	v, e := s.Settings.Value(ctx, "storage.active")
	if e != nil {
		return "", ErrUnavailable
	}
	if v == "" {
		v = "local"
	}
	return v, nil
}
func (s *Service) location(ctx context.Context, id string) (Location, error) {
	ls, e := s.Repo.Locations(ctx)
	if e != nil {
		return Location{}, ErrUnavailable
	}
	for _, l := range ls {
		if l.ID == id {
			return l, nil
		}
	}
	return Location{}, ErrNotFound
}
func (s *Service) store(l Location) (blob.Store, error) {
	var c Credentials
	if l.Credentials != "" {
		v, e := s.Secrets.Open(l.Credentials)
		if e != nil {
			return nil, ErrUnavailable
		}
		if json.Unmarshal([]byte(v), &c) != nil {
			return nil, ErrUnavailable
		}
	}
	v, e := s.Factory(l, c)
	if e != nil {
		return nil, ErrUnavailable
	}
	return v, nil
}
func (s *Service) Locations(ctx context.Context) (contracts.StorageLocationList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	active, e := s.active(ctx)
	if e != nil {
		return contracts.StorageLocationList{}, e
	}
	ls, e := s.Repo.Locations(ctx)
	if e != nil {
		return contracts.StorageLocationList{}, ErrUnavailable
	}
	v := contracts.StorageLocationList{Items: []contracts.StorageLocation{}, ActiveID: active}
	for _, l := range ls {
		if l.ID == "legacy-brand" {
			continue
		}
		l.Active = l.ID == active
		l.Configured = l.Provider == "local" || l.Credentials != ""
		l.FileCount, e = s.Repo.CountLocation(ctx, l.ID)
		if e != nil {
			return v, ErrUnavailable
		}
		v.Items = append(v.Items, l.StorageLocation)
	}
	return v, nil
}

var bucketPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{1,126}[a-z0-9]$`)

func validLocation(in contracts.StorageLocationInput) bool {
	if strings.TrimSpace(in.Name) == "" || len([]rune(in.Name)) > 80 || strings.IndexFunc(in.Name, unicode.IsControl) >= 0 {
		return false
	}
	if in.Provider != "minio" && in.Provider != "s3" && in.Provider != "oss" && in.Provider != "cos" {
		return false
	}
	if in.Provider == "oss" && in.Region == "" {
		return false
	}
	u, e := url.Parse(in.Endpoint)
	if e != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "" || strings.ContainsAny(in.Endpoint, " \t\r\n'\";\\") {
		return false
	}
	if in.Provider == "cos" && !strings.HasPrefix(u.Hostname(), in.Bucket+".") {
		return false
	}
	return bucketPattern.MatchString(in.Bucket) && !strings.ContainsAny(in.Region, " \t\r\n/;'\"") && len(in.Region) <= 128 && (in.Prefix == "" || blob.ValidKey(in.Prefix)) && len(in.Prefix) <= 200
}
func (s *Service) SaveLocation(ctx context.Context, input contracts.StorageLocationInput, locationID, actor string) (contracts.StorageLocation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !validLocation(input) {
		return contracts.StorageLocation{}, ErrInvalid
	}
	create := locationID == ""
	l := Location{StorageLocation: contracts.StorageLocation{ID: id(), Name: input.Name, Provider: input.Provider, Endpoint: input.Endpoint, Bucket: input.Bucket, Region: input.Region, Prefix: input.Prefix, PathStyle: input.PathStyle, CreatedAt: int(s.now().Unix())}}
	if !create {
		old, e := s.location(ctx, locationID)
		if e != nil {
			return l.StorageLocation, e
		}
		if old.Provider == "local" || old.Provider != input.Provider || old.Endpoint != input.Endpoint || old.Bucket != input.Bucket || old.Region != input.Region || old.Prefix != input.Prefix || old.PathStyle != input.PathStyle {
			return l.StorageLocation, ErrInvalid
		}
		l = old
		l.Name = input.Name
	}
	var c Credentials
	if l.Credentials != "" {
		v, e := s.Secrets.Open(l.Credentials)
		if e != nil || json.Unmarshal([]byte(v), &c) != nil {
			return l.StorageLocation, ErrUnavailable
		}
	}
	changed := false
	if input.AccessKey != "" {
		c.AccessKey = input.AccessKey
		changed = true
	}
	if input.SecretKey != "" {
		c.SecretKey = input.SecretKey
		changed = true
	}
	if c.AccessKey == "" || c.SecretKey == "" || len(c.AccessKey) > 512 || len(c.SecretKey) > 512 || strings.ContainsAny(c.AccessKey+c.SecretKey, "\r\n\x00") {
		return l.StorageLocation, ErrInvalid
	}
	if changed {
		raw, _ := json.Marshal(c)
		l.Credentials = s.Secrets.Seal(string(raw))
		l.Tested = false
	}
	if !create && changed {
		n, e := s.Repo.CountLocation(ctx, l.ID)
		if e != nil {
			return l.StorageLocation, ErrUnavailable
		}
		a, e := s.active(ctx)
		if e != nil {
			return l.StorageLocation, e
		}
		if n > 0 || a == l.ID {
			if e = s.probe(ctx, l); e != nil {
				return l.StorageLocation, e
			}
			l.Tested = true
		}
	}
	if e := s.Repo.SaveLocation(ctx, l, create, actor); e != nil {
		return l.StorageLocation, ErrUnavailable
	}
	s.invalidateOrigins()
	l.Configured = true
	return l.StorageLocation, nil
}
func (s *Service) probe(ctx context.Context, l Location) error {
	st, e := s.store(l)
	if e != nil {
		return e
	}
	k := "multipart/probe-" + id()
	target := k + "-copy"
	jobs := []Job{s.job(l.ID, k, s.now().Add(time.Hour).Unix()), s.job(l.ID, target, s.now().Add(time.Hour).Unix())}
	if e = s.Repo.Queue(ctx, jobs); e != nil {
		return ErrUnavailable
	}
	data := []byte(buildinfo.ProductName + " storage verification " + id())
	obj, e := st.Put(ctx, k, bytes.NewReader(data), int64(len(data)), "application/octet-stream")
	if e != nil {
		return ErrUnavailable
	}
	defer st.Delete(ctx, k)
	defer st.Delete(ctx, target)
	if e = st.Copy(ctx, k, target, obj.ETag); e != nil {
		return ErrUnavailable
	}
	r, info, e := st.Open(ctx, target)
	if e != nil {
		return ErrUnavailable
	}
	got, e := io.ReadAll(io.LimitReader(r, int64(len(data)+1)))
	r.Close()
	if e != nil || info.Size != int64(len(data)) || !bytes.Equal(got, data) {
		return ErrUnavailable
	}
	if e = st.Delete(ctx, target); e != nil {
		return ErrUnavailable
	}
	if e = st.Delete(ctx, k); e != nil {
		return ErrUnavailable
	}
	if mp, ok := st.(blob.Multipart); ok {
		upload, e := mp.BeginMultipart(ctx, k, "application/octet-stream")
		if e != nil {
			return ErrUnavailable
		}
		if _, e = mp.ListParts(ctx, k, upload); e != nil {
			return ErrUnavailable
		}
		if e = mp.AbortMultipart(ctx, k); e != nil {
			return ErrUnavailable
		}
	}
	for _, j := range jobs {
		if e = s.Repo.JobDone(ctx, j, true); e != nil {
			return ErrUnavailable
		}
	}
	return nil
}
func (s *Service) Test(ctx context.Context, locationID, actor string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	l, e := s.location(ctx, locationID)
	if e != nil {
		return e
	}
	if l.Provider != "local" {
		if e = s.probe(ctx, l); e != nil {
			return e
		}
	}
	l.Tested = true
	return s.Repo.SaveLocation(ctx, l, false, actor)
}
func (s *Service) ActivateLocation(ctx context.Context, locationID, actor string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	l, e := s.location(ctx, locationID)
	if e != nil {
		return e
	}
	if l.ID == "legacy-brand" || !l.Tested {
		return ErrNotReady
	}
	return s.Activate(ctx, l.ID, actor)
}
func (s *Service) RemoveLocation(ctx context.Context, locationID, actor string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	l, e := s.location(ctx, locationID)
	if e != nil {
		return e
	}
	active, e := s.active(ctx)
	if e != nil {
		return e
	}
	busy, e := s.Repo.BusyLocation(ctx, l.ID)
	if e != nil {
		return ErrUnavailable
	}
	if l.Provider == "local" || l.ID == active || busy {
		return ErrBusy
	}
	if e := s.Repo.RemoveLocation(ctx, l.ID, actor); e != nil {
		return e
	}
	s.invalidateOrigins()
	return nil
}
func (s *Service) Browser(ctx context.Context, locationID, origin string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, e := url.Parse(origin)
	if e != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "" {
		return ErrInvalid
	}
	l, e := s.location(ctx, locationID)
	if e != nil {
		return e
	}
	st, e := s.store(l)
	if e != nil {
		return e
	}
	v, ok := st.(BrowserStore)
	if !ok {
		return ErrInvalid
	}
	if e = v.Browser(ctx, origin); e != nil {
		return ErrUnavailable
	}
	return nil
}
func (s *Service) invalidateOrigins() {
	s.originsMu.Lock()
	s.cachedOrigins = nil
	s.originsValid = false
	s.originsVersion++
	s.originsMu.Unlock()
}

func (s *Service) Origins(ctx context.Context) []string {
	s.originsMu.RLock()
	if s.originsValid {
		out := append([]string(nil), s.cachedOrigins...)
		s.originsMu.RUnlock()
		return out
	}
	version := s.originsVersion
	s.originsMu.RUnlock()

	ls, e := s.Repo.Locations(ctx)
	if e != nil {
		return nil
	}
	result := []string{}
	for _, l := range ls {
		if l.Provider == "local" {
			continue
		}
		st, e := s.store(l)
		if e == nil {
			if b, ok := st.(BrowserStore); ok {
				result = append(result, b.Origin())
			}
		}
	}
	s.originsMu.Lock()
	if s.originsVersion == version {
		s.cachedOrigins = append([]string(nil), result...)
		s.originsValid = true
	}
	s.originsMu.Unlock()
	return result
}
func validFile(in contracts.FileUploadInput) bool {
	if strings.TrimSpace(in.OriginalName) == "" || len([]rune(in.OriginalName)) > 255 || strings.ContainsAny(in.OriginalName, "/\\") || strings.IndexFunc(in.OriginalName, unicode.IsControl) >= 0 || in.Size < 1 || int64(in.Size) > 64<<30 {
		return false
	}
	m, _, e := mime.ParseMediaType(in.MimeType)
	return e == nil && m == in.MimeType && len(m) <= 160
}
func (s *Service) job(location, key string, due int64) Job {
	return Job{ID: id(), LocationID: location, Key: key, Due: due}
}
func (s *Service) owned(ctx context.Context, fileID string, a Actor) (Record, error) {
	f, e := s.Repo.Get(ctx, fileID)
	if e != nil {
		return f, e
	}
	if f.Purpose != "user" || f.State == "deleted" || (!a.Admin && (f.CreatorID != a.ID || f.CreatorRealm != a.Realm)) || f.ExpiresAt > 0 && f.ExpiresAt <= int(s.now().Unix()) {
		return f, ErrNotFound
	}
	return f, nil
}

// readable resolves a file the actor may download: its own file, any same-realm
// file for administrators, or a same-realm file covered by one of the scopes
// the caller resolved from the current session state. It never accepts
// cross-realm rows, so a scope resolved in the user realm cannot reach
// administrator uploads.
func (s *Service) readable(ctx context.Context, fileID string, a Actor, scopes []ScopeFilter) (Record, error) {
	f, e := s.Repo.Get(ctx, fileID)
	if e != nil {
		return f, e
	}
	if f.Purpose != "user" || f.State == "deleted" || f.ExpiresAt > 0 && f.ExpiresAt <= int(s.now().Unix()) {
		return f, ErrNotFound
	}
	if !a.Admin && (f.CreatorID != a.ID || f.CreatorRealm != a.Realm) {
		allowed := false
		if f.CreatorRealm == a.Realm {
			for _, scope := range scopes {
				if scope.All {
					allowed = true
					break
				}
				for _, id := range scope.CreatorIDs {
					if id == f.CreatorID {
						allowed = true
						break
					}
				}
			}
		}
		if !allowed {
			return f, ErrNotFound
		}
	}
	return f, nil
}
func (s *Service) List(ctx context.Context, a Actor, search string, page int, scope ScopeFilter) (contracts.FileList, error) {
	if page < 1 || page > 100000 || len(search) > 255 {
		return contracts.FileList{}, ErrInvalid
	}
	// Administrators keep the instance-wide list; data scopes only narrow the
	// user-realm view.
	if a.Admin {
		scope = ScopeFilter{}
	}
	return s.Repo.List(ctx, a, search, page, scope)
}
func (s *Service) Upload(ctx context.Context, a Actor, input contracts.FileUploadInput) (contracts.FileUploadGrant, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !validFile(input) || input.Size > 1<<30 || input.Size > s.policy(ctx, "max_size_mb", 100)*1024*1024 {
		return contracts.FileUploadGrant{}, ErrInvalid
	}
	key, e := s.uploadTarget(ctx, input.OriginalName, input.UploadPath)
	if e != nil {
		return contracts.FileUploadGrant{}, e
	}
	active, e := s.active(ctx)
	if e != nil {
		return contracts.FileUploadGrant{}, e
	}
	l, e := s.location(ctx, active)
	if e != nil {
		return contracts.FileUploadGrant{}, e
	}
	if !l.Tested {
		return contracts.FileUploadGrant{}, ErrNotReady
	}
	st, e := s.store(l)
	if e != nil {
		return contracts.FileUploadGrant{}, e
	}
	now := s.now()
	ttl := s.policy(ctx, "upload_ttl", 900)
	f := Record{FileEntry: contracts.FileEntry{FileID: id(), OriginalName: input.OriginalName, MimeType: input.MimeType, Size: input.Size, StorageType: l.Provider, LocationID: l.ID, CreatorID: a.ID, CreatorRealm: a.Realm, CreatedAt: int(now.Unix()), State: "pending"}, Key: key, Staging: "pending/" + id(), Purpose: "user", UploadExpires: now.Add(time.Duration(ttl) * time.Second).Unix()}
	retention := s.policy(ctx, "retention_days", 0)
	if retention > 0 {
		f.ExpiresAt = int(now.Add(time.Duration(retention) * 24 * time.Hour).Unix())
	}
	cleanup := now.Add(time.Duration(s.policy(ctx, "pending_hours", 24)) * time.Hour).Unix()
	if cleanup < f.UploadExpires+60 {
		cleanup = f.UploadExpires + 60
	}
	f.CleanupAt = cleanup
	grant := blob.Grant{URL: "/api/v1/files/uploads/" + f.FileID + "/content", Method: "PUT", Headers: map[string]string{"Content-Type": "application/octet-stream"}, Fields: map[string]string{}}
	direct := l.Provider != "local"
	if direct {
		grant, e = st.SignPut(ctx, f.Staging, int64(f.Size), f.MimeType, time.Duration(ttl)*time.Second)
		if e != nil {
			return contracts.FileUploadGrant{}, ErrUnavailable
		}
	}
	jobs := []Job{s.job(l.ID, f.Staging, cleanup), s.job(l.ID, f.Key, cleanup)}
	if e = s.Repo.Create(ctx, f, jobs); e != nil {
		return contracts.FileUploadGrant{}, ErrUnavailable
	}
	return contracts.FileUploadGrant{FileID: f.FileID, Url: grant.URL, Method: grant.Method, Headers: grant.Headers, Fields: grant.Fields, Direct: direct, ExpiresAt: int(now.Add(time.Duration(ttl) * time.Second).Unix())}, nil
}
func (s *Service) Receive(ctx context.Context, a Actor, fileID string, source io.Reader, n int64) error {
	lock := s.fileLock(fileID)
	lock.Lock()
	defer lock.Unlock()
	s.mu.Lock()
	f, st, e := func() (Record, blob.Store, error) {
		f, e := s.owned(ctx, fileID, a)
		if e != nil {
			return f, nil, e
		}
		if isMultipart(f) || f.State != "pending" || f.StorageType != "local" || f.UploadExpires <= s.now().Unix() {
			return f, nil, ErrBusy
		}
		if n != int64(f.Size) {
			return f, nil, ErrInvalid
		}
		l, e := s.location(ctx, f.LocationID)
		if e != nil {
			return f, nil, e
		}
		st, e := s.store(l)
		return f, st, e
	}()
	s.mu.Unlock()
	if e != nil {
		return e
	}
	if _, e = st.Put(ctx, f.Staging, source, n, f.MimeType); e != nil {
		return ErrUnavailable
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	current, e := s.owned(ctx, fileID, a)
	if e != nil {
		return e
	}
	if current.State != "pending" || current.Staging != f.Staging || current.LocationID != f.LocationID || current.UploadExpires <= s.now().Unix() {
		return ErrBusy
	}
	return nil
}

// verifyHash computes content hashes for stores whose cheap Stat carries no
// ETag; only explicit verification moments pay for the extra read.
func (s *Service) verifyHash(ctx context.Context, st blob.Store, key string) (string, error) {
	v, ok := st.(blob.Verifier)
	if !ok {
		return "", ErrUnavailable
	}
	h, e := v.Hash(ctx, key)
	if e != nil {
		return "", ErrUnavailable
	}
	return h, nil
}

func (s *Service) Complete(ctx context.Context, a Actor, fileID string) (contracts.FileEntry, error) {
	lock := s.fileLock(fileID)
	lock.Lock()
	defer lock.Unlock()
	s.mu.Lock()
	f, st, e := func() (Record, blob.Store, error) {
		f, e := s.owned(ctx, fileID, a)
		if e != nil || f.State == "ready" {
			return f, nil, e
		}
		if isMultipart(f) || (f.State != "pending" && f.State != "copying") || f.CleanupAt <= s.now().Unix() {
			return f, nil, ErrBusy
		}
		l, e := s.location(ctx, f.LocationID)
		if e != nil {
			return f, nil, e
		}
		st, e := s.store(l)
		return f, st, e
	}()
	s.mu.Unlock()
	if e != nil || f.State == "ready" {
		return f.FileEntry, e
	}
	obj, e := st.Stat(ctx, f.Staging)
	if e != nil {
		return f.FileEntry, ErrUnavailable
	}
	if obj.Size != int64(f.Size) || (obj.MIME != "" && obj.MIME != f.MimeType) {
		return f.FileEntry, ErrInvalid
	}
	etag := obj.ETag
	if etag == "" {
		if etag, e = s.verifyHash(ctx, st, f.Staging); e != nil {
			return f.FileEntry, e
		}
	}
	s.mu.Lock()
	current, e := s.owned(ctx, fileID, a)
	if e == nil {
		if current.State != f.State || current.Staging != f.Staging || current.LocationID != f.LocationID || current.Key != f.Key || current.CleanupAt <= s.now().Unix() {
			e = ErrBusy
		} else {
			f = current
			f.State = "copying"
			if e = s.Repo.Change(ctx, f, nil, a.ID); e != nil {
				e = ErrUnavailable
			}
		}
	}
	s.mu.Unlock()
	if e != nil {
		return f.FileEntry, e
	}
	if e = st.Copy(ctx, f.Staging, f.Key, etag); e != nil {
		return f.FileEntry, ErrUnavailable
	}
	confirmed, e := st.Stat(ctx, f.Key)
	if e != nil || confirmed.Size != obj.Size || (confirmed.MIME != "" && confirmed.MIME != f.MimeType) {
		return f.FileEntry, ErrUnavailable
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	current, e = s.owned(ctx, fileID, a)
	if e != nil {
		return f.FileEntry, e
	}
	if current.State != "copying" || current.Staging != f.Staging || current.LocationID != f.LocationID || current.Key != f.Key || current.CleanupAt <= s.now().Unix() {
		return f.FileEntry, ErrBusy
	}
	current.State = "ready"
	current.ETag = etag
	current.Staging = ""
	if e = s.Repo.Change(ctx, current, nil, a.ID); e != nil {
		return f.FileEntry, ErrUnavailable
	}
	return current.FileEntry, nil
}

// Access signs a short-lived download for a file inside the actor's own
// ownership (or the administrator instance surface). It satisfies the
// platform.AvatarFiles port, which has no scope parameter.
func (s *Service) Access(ctx context.Context, a Actor, fileID string) (contracts.FileAccess, error) {
	return s.AccessScoped(ctx, a, fileID)
}

// AccessScoped signs a short-lived download. Scopes must be re-resolved by the
// caller on every issuance, so a grant never outlives the session's current
// data scope; without a covering scope only the actor's own files (or all
// files for administrators) are signable.
func (s *Service) AccessScoped(ctx context.Context, a Actor, fileID string, scopes ...ScopeFilter) (contracts.FileAccess, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f, e := s.readable(ctx, fileID, a, scopes)
	if e != nil {
		return contracts.FileAccess{}, e
	}
	return s.signAccess(ctx, f, false)
}

// inlineMimeTypes whitelists MIME types that render safely inside a sandboxed
// frame. SVG, HTML and everything executable stay attachment-only.
var inlineMimeTypes = map[string]bool{
	"image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true,
	"application/pdf": true, "text/plain": true,
}

// InlinePreview reports whether the file's bare MIME type may render inline in
// a sandboxed viewer. Parameters such as charset are ignored.
func InlinePreview(mimeType string) bool {
	bare, _, err := mime.ParseMediaType(mimeType)
	return err == nil && inlineMimeTypes[bare]
}

func (s *Service) signAccess(ctx context.Context, f Record, inline bool) (contracts.FileAccess, error) {
	if f.State != "ready" {
		return contracts.FileAccess{}, ErrBusy
	}
	now := s.now()
	ttl := s.policy(ctx, "url_ttl", 300)
	if f.ExpiresAt > 0 {
		remaining := f.ExpiresAt - int(now.Unix())
		if remaining <= 0 {
			return contracts.FileAccess{}, ErrNotFound
		}
		ttl = min(ttl, remaining)
	}
	if ttl <= 0 {
		return contracts.FileAccess{}, ErrNotFound
	}
	expires := now.Add(time.Duration(ttl) * time.Second).Unix()
	l, e := s.location(ctx, f.LocationID)
	if e != nil {
		return contracts.FileAccess{}, e
	}
	st, e := s.store(l)
	if e != nil {
		return contracts.FileAccess{}, e
	}
	// The preview flag survives signing only for whitelisted MIME types; the
	// download endpoint re-checks before honouring an inline request.
	preview := inline && InlinePreview(f.MimeType)
	var target string
	if l.Provider == "local" {
		payload := fmt.Sprintf("unicore-file-access:v2:%s:%d", f.FileID, expires)
		target = "/api/v1/files/" + f.FileID + "/content?expires=" + strconv.FormatInt(expires, 10) + "&signature=" + url.QueryEscape(s.Secrets.Seal(payload))
		if preview {
			target += "&disposition=inline"
		}
	} else {
		target, e = st.SignGet(ctx, f.Key, f.OriginalName, time.Duration(ttl)*time.Second, preview)
		if e != nil {
			return contracts.FileAccess{}, ErrUnavailable
		}
	}
	return contracts.FileAccess{Url: target, ExpiresAt: int(expires)}, nil
}
func (s *Service) Download(ctx context.Context, fileID, signature string, expires int64) (io.ReadCloser, Record, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f, e := s.Repo.Get(ctx, fileID)
	if e != nil {
		return nil, f, ErrNotFound
	}
	now := s.now().Unix()
	if (f.Purpose != "user" && f.Purpose != "branding") || f.State != "ready" || f.FileID != fileID || expires <= now || expires > now+3600 || f.ExpiresAt > 0 && int64(f.ExpiresAt) <= now {
		return nil, f, ErrNotFound
	}
	raw, e := s.Secrets.Open(signature)
	if e != nil {
		return nil, f, ErrNotFound
	}
	valid := false
	parts := strings.Split(raw, ":")
	if len(parts) == 4 && parts[0] == "unicore-file-access" && parts[1] == "v2" && parts[2] == fileID {
		signedExpiry, parseErr := strconv.ParseInt(parts[3], 10, 64)
		valid = parseErr == nil && signedExpiry == expires
	} else {
		first, last := strings.IndexByte(raw, ':'), strings.LastIndexByte(raw, ':')
		if first > 0 && last > first+1 {
			signedExpiry, parseErr := strconv.ParseInt(raw[last+1:], 10, 64)
			valid = parseErr == nil && raw[:first] == fileID && signedExpiry == expires && blob.ValidKey(raw[first+1:last])
		}
	}
	if !valid {
		return nil, f, ErrNotFound
	}
	l, e := s.location(ctx, f.LocationID)
	if e != nil {
		return nil, f, e
	}
	st, e := s.store(l)
	if e != nil {
		return nil, f, e
	}
	r, _, e := st.Open(ctx, f.Key)
	if e != nil {
		return nil, f, ErrNotFound
	}
	return r, f, nil
}
func (s *Service) remove(ctx context.Context, f Record, actor string) error {
	jobs := []Job{}
	due := s.now().Add(3660 * time.Second).Unix()
	if f.Key != "" {
		jobs = append(jobs, s.job(f.LocationID, f.Key, due))
	}
	if f.Staging != "" {
		jobs = append(jobs, s.job(f.LocationID, f.Staging, max(due, f.UploadExpires)))
	}
	f.State = "deleted"
	return s.Repo.Remove(ctx, f, jobs, actor)
}
func (s *Service) ReferenceStatus(ctx context.Context, fileID string) (bool, error) {
	for _, checker := range s.References {
		if checker == nil {
			continue
		}
		referenced, err := checker.Referenced(ctx, fileID)
		if err != nil {
			return false, ErrUnavailable
		}
		if referenced {
			return true, nil
		}
	}
	return false, nil
}
func (s *Service) ensureUnreferenced(ctx context.Context, f Record) error {
	referenced, err := s.ReferenceStatus(ctx, f.FileID)
	if err != nil {
		return err
	}
	if referenced {
		return ErrBusy
	}
	return nil
}

// WithReferenceGuard coordinates a business write that validates and persists a
// file reference with file deletion. Callers must keep validation and persistence
// inside fn so either the reference commits before deletion checks, or deletion
// completes before validation begins.
func (s *Service) WithReferenceGuard(ctx context.Context, fn func() error) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	s.referenceMu.Lock()
	defer s.referenceMu.Unlock()
	return fn()
}

func (s *Service) Delete(ctx context.Context, a Actor, fileID string) error {
	s.referenceMu.Lock()
	defer s.referenceMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	f, e := s.owned(ctx, fileID, a)
	if e != nil {
		return e
	}
	if e = s.ensureUnreferenced(ctx, f); e != nil {
		return e
	}
	return s.remove(ctx, f, a.ID)
}
func (s *Service) expireFiles(ctx context.Context) error {
	s.referenceMu.Lock()
	defer s.referenceMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	expired, e := s.Repo.Expired(ctx, s.now().Unix(), s.cleanupCursor)
	if e != nil {
		return ErrUnavailable
	}
	for _, f := range expired {
		referenced, err := s.ReferenceStatus(ctx, f.FileID)
		if err != nil {
			return err
		}
		if referenced {
			continue
		}
		if e = s.remove(ctx, f, "system"); e != nil {
			return ErrUnavailable
		}
	}
	s.cleanupCursor = ""
	if len(expired) == 25 {
		s.cleanupCursor = expired[len(expired)-1].FileID
	}
	return nil
}

func (s *Service) Cleanup(ctx context.Context) error {
	if err := s.expireFiles(ctx); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	jobs, e := s.Repo.Jobs(ctx, s.now().Unix())
	if e != nil {
		return ErrUnavailable
	}
	for _, j := range jobs {
		ref, e := s.Repo.Referenced(ctx, j.LocationID, j.Key, s.now().Unix())
		if e != nil {
			return ErrUnavailable
		}
		ok := ref
		if !ref {
			l, e := s.location(ctx, j.LocationID)
			if e == nil {
				st, e := s.store(l)
				if e == nil {
					ok = true
					if strings.HasPrefix(j.Key, "multipart/") || strings.HasPrefix(j.Key, "objects/") {
						mp, exists := st.(blob.Multipart)
						ok = exists && mp.AbortMultipart(ctx, j.Key) == nil
					}
					if ok {
						ok = st.Delete(ctx, j.Key) == nil
					}
				}
			}
		}
		if e = s.Repo.JobDone(ctx, j, ok); e != nil {
			return ErrUnavailable
		}
	}
	return nil
}

// Migrate streams between providers; cloud-internal upload confirmation uses Copy instead.
func (s *Service) Migrate(ctx context.Context, a Actor, fileID, target string) (contracts.FileEntry, error) {
	lock := s.fileLock(fileID)
	lock.Lock()
	defer lock.Unlock()
	if !a.Admin {
		return contracts.FileEntry{}, ErrNotFound
	}
	f, e := s.Repo.Get(ctx, fileID)
	if e != nil || f.State == "deleted" || (f.Purpose != "user" && f.Purpose != "branding") {
		return f.FileEntry, ErrNotFound
	}
	if f.State != "ready" {
		return f.FileEntry, ErrBusy
	}
	if f.LocationID == target {
		return f.FileEntry, nil
	}
	source, e := s.location(ctx, f.LocationID)
	if e != nil {
		return f.FileEntry, e
	}
	dest, e := s.location(ctx, target)
	if e != nil {
		return f.FileEntry, e
	}
	if !dest.Tested || target == "legacy-brand" {
		return f.FileEntry, ErrNotReady
	}
	if source.Provider != "local" && dest.Provider != "local" {
		return f.FileEntry, ErrInvalid
	}
	from, e := s.store(source)
	if e != nil {
		return f.FileEntry, e
	}
	to, e := s.store(dest)
	if e != nil {
		return f.FileEntry, e
	}
	key := path.Join(path.Dir(f.Key), id())
	orphan := s.job(target, key, s.now().Add(2*time.Hour).Unix())
	if e = s.Repo.Queue(ctx, []Job{orphan}); e != nil {
		return f.FileEntry, ErrUnavailable
	}
	r, obj, e := from.Open(ctx, f.Key)
	if e != nil {
		return f.FileEntry, ErrUnavailable
	}
	defer r.Close()
	// Streaming reads carry no hash; cloud ETags are compared directly, local
	// sources are checked against the stored sha256 after the copy read below.
	if obj.Size != int64(f.Size) || f.ETag != "" && obj.ETag != "" && obj.ETag != f.ETag {
		return f.FileEntry, ErrUnavailable
	}
	h := sha256.New()
	written, e := to.Put(ctx, key, io.TeeReader(r, h), int64(f.Size), f.MimeType)
	if e != nil || written.Size != int64(f.Size) || obj.Size != int64(f.Size) {
		return f.FileEntry, ErrUnavailable
	}
	// The record's digest guards against silent source drift between records.
	if digest := hex.EncodeToString(h.Sum(nil)); fingerprintPattern.MatchString(f.ETag) && digest != f.ETag {
		return f.FileEntry, ErrUnavailable
	}
	verify, info, e := to.Open(ctx, key)
	if e != nil {
		return f.FileEntry, ErrUnavailable
	}
	h2 := sha256.New()
	n, e := io.Copy(h2, io.LimitReader(verify, int64(f.Size)+1))
	verify.Close()
	if e != nil || n != int64(f.Size) || info.Size != n || !bytes.Equal(h.Sum(nil), h2.Sum(nil)) {
		return f.FileEntry, ErrUnavailable
	}
	// Copying can take minutes. Keep reads and unrelated uploads available, then
	// recheck metadata under the transition lock so a concurrent deletion cannot
	// be resurrected by the completed copy. Failed copies remain queued orphans.
	s.mu.Lock()
	defer s.mu.Unlock()
	current, err := s.Repo.Get(ctx, fileID)
	if err != nil || current.State != "ready" || current.LocationID != f.LocationID || current.Key != f.Key || current.ETag != f.ETag || current.Size != f.Size {
		return f.FileEntry, ErrBusy
	}
	old := s.job(f.LocationID, f.Key, s.now().Add(3660*time.Second).Unix())
	f.LocationID = dest.ID
	f.StorageType = dest.Provider
	f.Key = key
	f.ETag = written.ETag
	if e = s.Repo.Change(ctx, f, []Job{old}, a.ID); e != nil {
		return f.FileEntry, ErrUnavailable
	}
	return f.FileEntry, nil
}
