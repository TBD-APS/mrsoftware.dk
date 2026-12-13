package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os/exec"
	"path"
	"runtime"
	"strconv"
	"strings"
	"time"
)

//go:embed public.zip
var payload []byte

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"

func main() {
	port := flag.Int("port", 4189, "loopback port (0 selects a free port, without a persistent browser address)")
	noOpen := flag.Bool("no-open", false, "show the local URL without opening the default browser")
	flag.Parse()
	if *port < 0 || *port > 65535 {
		log.Fatal("Invalid port")
	}
	z, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		log.Fatal(err)
	}
	files := make(map[string]*zip.File)
	for _, f := range z.File {
		if !f.FileInfo().IsDir() {
			files["/"+f.Name] = f
		}
	}
	ln, err := net.Listen("tcp4", "127.0.0.1:"+strconv.Itoa(*port))
	if err != nil {
		log.Fatalf("Couldn't start the local demo. Close the other demo window or pass -port with a free port: %v", err)
	}
	host := ln.Addr().String()
	server := &http.Server{
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 << 10,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Security-Policy", csp)
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
			w.Header().Set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
			if r.Host != host || (r.Header.Get("Sec-Fetch-Site") == "cross-site" && r.Header.Get("Sec-Fetch-Mode") != "navigate") {
				http.Error(w, "Loopback only", http.StatusForbidden)
				return
			}
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				w.Header().Set("Allow", "GET, HEAD")
				http.Error(w, "Read-only server", http.StatusMethodNotAllowed)
				return
			}
			requestPath := r.URL.Path
			if strings.HasSuffix(requestPath, "/") {
				requestPath += "index.html"
			}
			file := files[requestPath]
			if file == nil {
				http.NotFound(w, r)
				return
			}
			contentType := mime.TypeByExtension(path.Ext(requestPath))
			switch path.Ext(requestPath) {
			case ".js", ".mjs":
				contentType = "text/javascript; charset=utf-8"
			case ".webmanifest":
				contentType = "application/manifest+json"
			}
			if contentType == "" {
				contentType = "application/octet-stream"
			}
			src, err := file.Open()
			if err != nil {
				http.Error(w, "Could not read packaged file", http.StatusInternalServerError)
				return
			}
			defer src.Close()
			w.Header().Set("Content-Type", contentType)
			// The shipped app has fixed assets and versioned PWA caches; do not
			// let the HTTP cache mix different launcher versions.
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("Content-Length", strconv.FormatUint(file.UncompressedSize64, 10))
			if r.Method == http.MethodGet {
				_, _ = io.Copy(w, src)
			}
		}),
	}
	url := "http://" + host + "/"
	fmt.Println("MR Software offline pilot: " + url)
	fmt.Println("Keep this window open. Press Ctrl+C to stop.")
	if !*noOpen {
		var cmd *exec.Cmd
		switch runtime.GOOS {
		case "windows":
			cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
		case "darwin":
			cmd = exec.Command("open", url)
		default:
			cmd = exec.Command("xdg-open", url)
		}
		go func() { _ = cmd.Run() }()
	}
	log.Fatal(server.Serve(ln))
}
