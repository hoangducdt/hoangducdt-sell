package auth

// DefaultGoogleClient is the project's own OAuth client on Google (type Desktop app), as DefaultClientID is
// its app on Microsoft: no one has to make one to sign in. Google holds a Desktop app's secret not
// confidential (RFC 8252: an installed app cannot keep one) and asks for it all the same. A client of one's
// own, in gdrive-client.json beside the config, comes first (docs/6.160.0-google-oauth-app.md).
var DefaultGoogleClient = GoogleClient{
	ID:     "155148254652-he0446fin08s7tg8a3ejosl2kqt48m7d.apps.googleusercontent.com",
	Secret: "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",
}
