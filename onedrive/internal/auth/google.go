package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"sell-onedrive/internal/remote"
)

// DriveScope: read and write the whole Drive. Google's device-code flow refuses it, hence the browser.
const DriveScope = "https://www.googleapis.com/auth/drive"

// ErrScope: the box for Drive was left unticked on the consent page.
var ErrScope = errors.New("signed in, but access to Google Drive was not granted: tick the Drive box on the consent screen")

// loginTime is how long the browser may take.
const loginTime = 15 * time.Minute

// GoogleClient is the OAuth client of a "Desktop app". Its secret is not confidential by Google's own
// account, but never shown either.
type GoogleClient struct {
	ID     string `json:"client_id"`
	Secret string `json:"client_secret"`
}

// LoadGoogleClient reads the JSON file the Google Cloud Console offers for a Desktop client.
func LoadGoogleClient(path string) (GoogleClient, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return GoogleClient{}, err
	}
	var f struct {
		Installed GoogleClient `json:"installed"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return GoogleClient{}, fmt.Errorf("%s: %w", path, err)
	}
	if f.Installed.ID == "" {
		return GoogleClient{}, fmt.Errorf("%s: no \"installed\" client: create an OAuth client of type Desktop app", path)
	}
	return f.Installed, nil
}

// Google signs in with the authorization-code flow and PKCE: the browser comes back to a one-off server
// on 127.0.0.1.
type Google struct {
	Client   GoogleClient
	AuthURL  string       // [Google's]
	TokenURL string       // [Google's]
	HTTP     *http.Client // [as Flow]
}

var _ Provider = (*Google)(nil)

func (g *Google) clock() time.Time { return time.Now() }

func (g *Google) grant(ctx context.Context, form url.Values) (*Token, error) {
	form.Set("client_id", g.Client.ID)
	if g.Client.Secret != "" {
		form.Set("client_secret", g.Client.Secret)
	}
	u := g.TokenURL
	if u == "" {
		u = "https://oauth2.googleapis.com/token"
	}
	return grant(ctx, g.HTTP, u, form, g.clock())
}

// Refresh trades the refresh token for an access token (Google rarely gives another refresh token).
func (g *Google) Refresh(ctx context.Context, refreshToken string) (*Token, error) {
	return g.grant(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {refreshToken}})
}

// donePage is what the browser shows at the end, in its user's language.
func donePage(w http.ResponseWriter, r *http.Request, ok bool) {
	lang, _, _ := strings.Cut(r.Header.Get("Accept-Language"), ",")
	texts := map[string][2]string{
		"vi": {"Đã đăng nhập. Bạn có thể đóng thẻ này và quay lại Sell.", "Chưa đăng nhập được. Đóng thẻ này và xem trong Cài đặt của Sell."},
		"zh": {"已登录。您可以关闭此标签页并返回 Sell。", "登录未完成。请关闭此标签页，并在 Sell 的设置中查看。"},
		"en": {"Signed in. You can close this tab and go back to Sell.", "Not signed in. Close this tab and look in Sell's settings."},
	}
	l := strings.ToLower(lang[:min(2, len(lang))])
	if _, known := texts[l]; !known {
		l = "en"
	}
	t := texts[l][0]
	if !ok {
		t = texts[l][1]
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Referrer-Policy", "no-referrer") // (the address holds the code)
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="%s"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sell</title><body style="font:18px/1.5 system-ui;margin:20vh auto;max-width:32em;padding:0 1em;text-align:center;color-scheme:light dark">%s`, l, t)
}

// Login gives show the page to open in the browser (no code to type) and waits for it to come back.
func (g *Google) Login(ctx context.Context, show func(remote.Prompt)) (*Token, error) {
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	redirect := "http://" + ln.Addr().String()
	state, verifier := rand.Text(), rand.Text()+rand.Text() // 52 characters, the standard asks for 43–128
	sum := sha256.Sum256([]byte(verifier))

	type answer struct {
		code string
		err  error
	}
	got := make(chan answer, 1)
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		// any page or program on this machine can call this port: only the answer to our own request counts
		if r.URL.Path != "/" || q.Get("state") != state {
			http.Error(w, "not the sign-in answer", http.StatusBadRequest)
			return
		}
		a := answer{code: q.Get("code")}
		switch e := q.Get("error"); {
		case e == "access_denied":
			a.err = ErrDeclined
		case e != "":
			a.err = fmt.Errorf("google: sign-in refused: %q", e)
		case a.code == "":
			a.err = errors.New("google: sign-in answer without a code")
		}
		donePage(w, r, a.err == nil)
		select {
		case got <- a:
		default: // the page reloaded
		}
	})}
	go func() { _ = srv.Serve(ln) }()
	defer func() {
		// let the browser get its page before the port closes
		sctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if srv.Shutdown(sctx) != nil {
			srv.Close()
		}
	}()

	page := g.AuthURL
	if page == "" {
		page = "https://accounts.google.com/o/oauth2/v2/auth"
	}
	show(remote.Prompt{ExpiresIn: int(loginTime / time.Second), URL: page + "?" + url.Values{
		"client_id": {g.Client.ID}, "redirect_uri": {redirect}, "response_type": {"code"}, "scope": {DriveScope}, "state": {state},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(sum[:])},
		"code_challenge_method": {"S256"},
		// a second sign-in gets a refresh token too
		"access_type": {"offline"}, "prompt": {"consent"},
	}.Encode()})

	timer := time.NewTimer(loginTime)
	defer timer.Stop()
	var a answer
	select {
	case a = <-got:
	case <-timer.C:
		return nil, ErrExpired
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if a.err != nil {
		return nil, a.err
	}
	t, err := g.grant(ctx, url.Values{"grant_type": {"authorization_code"}, "code": {a.code},
		"code_verifier": {verifier}, "redirect_uri": {redirect}})
	if err != nil {
		return nil, err
	}
	if !slices.Contains(strings.Fields(t.Scope), DriveScope) {
		return nil, ErrScope
	}
	if t.RefreshToken == "" {
		return nil, errors.New("google: token answer without a refresh token")
	}
	return t, nil
}
