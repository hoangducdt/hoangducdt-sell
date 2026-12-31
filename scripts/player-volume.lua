local mp = require("mp")
local assdraw = require("mp.assdraw")
local opts = { surface = "#101418", text = "#e0e2e8", primary = "#9ccaff", faint = "#8c9199" }
require("mp.options").read_options(opts, "sell_volume")

local BAR, MAX, SNAP = 56, 200, 4
local overlay = mp.create_osd_overlay("ass-events")
local state = { b = 0, w = 0, h = 0, volume = 100, mute = false, drag = false }

local function bgr(hex) return (hex:gsub("#?(%x%x)(%x%x)(%x%x)", "%3%2%1")) end

local function place()
    local u = state.b * state.h / BAR
    if u <= 0 or state.w <= 0 then return nil end
    local w, h = math.min(188 * u, state.w - 8 * u), 34 * u
    local x1, y1 = state.w - 8 * u, state.h - state.b * state.h - 6 * u
    local x0, y0 = x1 - w, y1 - h
    return { u = u, x0 = x0, y0 = y0, x1 = x1, y1 = y1, t0 = x0 + 14 * u, t1 = x1 - 56 * u, cy = (y0 + y1) / 2 }
end

local function shape(ass, color, alpha, draw)
    ass:new_event()
    ass:append(string.format("{\\an7\\pos(0,0)\\bord0\\shad0\\blur0\\1c&H%s&\\1a&H%02X&}", bgr(color), alpha))
    ass:draw_start()
    draw(ass)
    ass:draw_stop()
end

local function hide()
    overlay:remove()
    mp.disable_key_bindings("sell_volume")
end

local function render()
    local p = state.drag and state.held or place()
    if not p then return hide() end
    local u, level = p.u, state.mute and 0 or math.min(state.volume, MAX)
    local at = function(v) return p.t0 + (p.t1 - p.t0) * v / MAX end
    local ass = assdraw.ass_new()
    shape(ass, opts.surface, 0x30, function(a) a:round_rect_cw(p.x0, p.y0, p.x1, p.y1, 10 * u) end)
    shape(ass, opts.faint, 0x60, function(a) a:round_rect_cw(p.t0, p.cy - 2 * u, p.t1, p.cy + 2 * u, 2 * u) end)
    shape(ass, opts.text, 0x40, function(a) a:rect_cw(at(100) - 0.75 * u, p.cy - 7 * u, at(100) + 0.75 * u, p.cy + 7 * u) end)
    if level > 0 then shape(ass, opts.primary, 0, function(a) a:round_rect_cw(p.t0, p.cy - 2 * u, at(level), p.cy + 2 * u, 2 * u) end) end
    shape(ass, opts.primary, 0, function(a) a:round_rect_cw(at(level) - 7 * u, p.cy - 7 * u, at(level) + 7 * u, p.cy + 7 * u, 7 * u) end)
    ass:new_event()
    ass:append(string.format("{\\an6\\pos(%f,%f)\\bord0\\shad0\\fs%f\\1c&H%s&}%d%%", p.x1 - 12 * u, p.cy, 16 * u, bgr(opts.text), math.floor(level + 0.5)))
    overlay.res_x, overlay.res_y, overlay.z, overlay.data = state.w, state.h, 1000, ass.text
    overlay:update()
    mp.set_mouse_area(p.x0, p.y0, p.x1, p.y1, "sell_volume")
    mp.enable_key_bindings("sell_volume")
end

local function follow()
    local pos = mp.get_property_native("mouse-pos")
    if not (state.drag and state.held and pos) then return end
    local v = (pos.x - state.held.t0) / (state.held.t1 - state.held.t0) * MAX
    v = math.max(0, math.min(MAX, math.floor(v + 0.5)))
    if math.abs(v - 100) <= SNAP then v = 100 end
    mp.set_property_bool("mute", false)
    mp.set_property_number("volume", v)
end

mp.set_key_bindings({
    { "mbtn_left", function() state.drag, state.held = false, nil; render() end, function() state.held = place(); state.drag = state.held ~= nil; follow() end },
    { "mbtn_left_dbl", "ignore" }
}, "sell_volume", "force")
hide()

mp.observe_property("user-data/osc/margins", "native", function(_, m) state.b = m and m.b or 0; render() end)
mp.observe_property("osd-dimensions", "native", function(_, d) state.w, state.h = d and d.w or 0, d and d.h or 0; render() end)
mp.observe_property("volume", "number", function(_, v) state.volume = v or 100; render() end)
mp.observe_property("mute", "bool", function(_, m) state.mute = m == true; render() end)
mp.observe_property("mouse-pos", "native", follow)
