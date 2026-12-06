package app

import (
	"io/fs"
	"regexp"
)

// scriptSrc captures the src of a <script> tag's attributes.
var scriptSrc = regexp.MustCompile(`(?i)\bsrc\s*=\s*["']?([^"'\s>]+)`)

// buildVersion identifies the frontend build: the path of the entry script in
// the built index.html, which Vite names by content hash. API responses carry
// it in X-App-Version so a tab left open across a deploy can tell its code is
// stale and reload. Empty when there's no built frontend.
func buildVersion(web fs.FS) string {
	if web == nil {
		return ""
	}
	b, err := fs.ReadFile(web, "index.html")
	if err != nil {
		return ""
	}
	for _, m := range scriptTag.FindAllSubmatch(b, -1) {
		if src := scriptSrc.FindSubmatch(m[1]); src != nil {
			return string(src[1])
		}
	}
	return ""
}
