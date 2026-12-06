package app

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"testing/fstest"
)

func TestBuildVersion(t *testing.T) {
	web := fstest.MapFS{"index.html": {Data: []byte(`<head><script>theme()</script>` +
		`<script type="module" crossorigin src="/assets/index-Ab12.js"></script></head>`)}}
	if v := buildVersion(web); v != "/assets/index-Ab12.js" {
		t.Errorf("buildVersion = %q", v)
	}
	if v := buildVersion(fstest.MapFS{}); v != "" {
		t.Errorf("no index.html: buildVersion = %q", v)
	}
	if v := buildVersion(nil); v != "" {
		t.Errorf("nil web: buildVersion = %q", v)
	}
}

func TestAPIResponsesCarryAppVersion(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "t.db")
	db, err := OpenDB(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	rdb, err := OpenReadDB(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { rdb.Close() })
	web := fstest.MapFS{"index.html": {Data: []byte(`<script type="module" src="/assets/index-Ab12.js"></script>`)}}
	h, err := NewServer(db, rdb, Options{Limits: testLimits, Web: web})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	res, err := http.Get(srv.URL + "/api/health")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if v := res.Header.Get("X-App-Version"); v != "/assets/index-Ab12.js" {
		t.Errorf("X-App-Version = %q", v)
	}
}
