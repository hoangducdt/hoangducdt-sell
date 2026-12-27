package rescue

type words struct {
	Title, Password, User, Other, Enter, Safe, Log, Retry, Restart, Off, Checking, Caps, Back, Why, NoAnswer, Wrong, More string
	Reasons                                                                                                               map[string]string
}

var languages = map[string]*words{
	"vi": {
		Title: "Sell · chế độ cứu hộ", Password: "Mật khẩu", User: "Tên đăng nhập", Other: "Khác", Enter: "Vào phiên", Safe: "Phiên an toàn",
		Log: "Xem lỗi", Retry: "Mở lại màn chào", Restart: "Khởi động lại", Off: "Tắt máy", Checking: "Đang kiểm tra…", Caps: "Caps Lock đang bật",
		Back: "Esc: quay lại · ↑ ↓: cuộn", Why: "Màn chào không chạy được: ", NoAnswer: "Phần đăng nhập không trả lời", Wrong: "Sai mật khẩu, thử lại",
		More: "Tab, ← →: chọn · Enter: bấm",
		Reasons: map[string]string{
			"the sign-in screen stopped":                "nó đã thoát",
			"the sign-in screen stopped before drawing": "nó thoát trước khi vẽ xong",
			"the sign-in screen did not draw in time":   "nó không vẽ kịp",
			"already signed in":                         "Người này đang đăng nhập",
			"this account cannot sign in here":          "Tài khoản này không đăng nhập được ở đây",
			"this session is not installed":             "Phiên này không còn trên máy",
			"could not read the log":                    "Không đọc được nhật ký",
			"this account cannot read the log":          "Tài khoản này không được đọc nhật ký — chọn người quản trị máy",
		},
	},
	"en": {
		Title: "Sell · rescue sign-in", Password: "Password", User: "User name", Other: "Other", Enter: "Sign in", Safe: "Safe session",
		Log: "Show errors", Retry: "Try the sign-in screen again", Restart: "Restart", Off: "Shut down", Checking: "Checking…", Caps: "Caps Lock is on",
		Back: "Esc: back · ↑ ↓: scroll", Why: "The sign-in screen could not run: ", NoAnswer: "The sign-in helper did not answer", Wrong: "Wrong password, try again",
		More: "Tab, ← →: choose · Enter: press",
	},
	"zh": {
		Title: "Sell · 救援登录", Password: "密码", User: "用户名", Other: "其他", Enter: "登录", Safe: "安全会话",
		Log: "查看错误", Retry: "重新打开登录界面", Restart: "重启", Off: "关机", Checking: "正在检查…", Caps: "大写锁定已开启",
		Back: "Esc：返回 · ↑ ↓：滚动", Why: "登录界面无法运行：", NoAnswer: "登录服务没有响应", Wrong: "密码错误，请重试",
		More: "Tab、← →：选择 · Enter：按下",
		Reasons: map[string]string{
			"the sign-in screen stopped":                "它已退出",
			"the sign-in screen stopped before drawing": "它在显示之前就退出了",
			"the sign-in screen did not draw in time":   "它没有及时显示",
			"already signed in":                         "该用户已登录",
			"this account cannot sign in here":          "此账户无法在此登录",
			"this session is not installed":             "此会话已不在本机",
			"could not read the log":                    "无法读取日志",
			"this account cannot read the log":          "此账户无权读取日志，请选择管理员",
		},
	},
}

func (w *words) reason(text string) string {
	if s, ok := w.Reasons[text]; ok {
		return s
	}
	return text
}
