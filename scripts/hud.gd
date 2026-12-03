extends CanvasLayer
## All 2D UI built in code: main menu, HUD, crosshair, hitmarker, killfeed,
## radar, buy menu, scope overlay, damage vignette, banners.

signal play_pressed
signal howto_pressed
signal quit_pressed
signal resume_pressed
signal to_menu_pressed
signal buy_requested(item_id: String)

const ORANGE := Color(0.94, 0.67, 0.16)
const CYAN := Color(0.35, 0.8, 1.0)
const RED := Color(1.0, 0.3, 0.25)

var radar  # radar.gd instance (untyped on purpose)
var crosshair_parts: Array = []
var hitmarker_parts: Array = []
var hitmarker_timer := 0.0
var hp_label: Label
var armor_label: Label
var ammo_label: Label
var weapon_label: Label
var money_label: Label
var timer_label: Label
var score_label: Label
var killfeed_box: VBoxContainer
var message_label: Label
var banner_label: Label
var hint_label: Label
var vignette: ColorRect
var scope_rect: TextureRect
var bomb_bar: ProgressBar
var bomb_label: Label
var buy_panel: PanelContainer
var buy_money_label: Label
var menu_root: Control
var howto_panel: PanelContainer
var pause_root: Control
var hud_root: Control
var spread_px := 8.0


func _ready() -> void:
	layer = 10
	_build_hud()
	_build_menu()
	_build_pause()
	_build_buy_menu()
	hud_root.visible = false


func _label(text: String, size: int, color: Color, parent: Node) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.9))
	l.add_theme_constant_override("outline_size", 6)
	parent.add_child(l)
	return l


func _build_hud() -> void:
	hud_root = Control.new()
	hud_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(hud_root)

	# radar
	radar = preload("res://scripts/radar.gd").new()
	radar.custom_minimum_size = Vector2(190, 190)
	radar.size = Vector2(190, 190)
	radar.position = Vector2(16, 16)
	radar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(radar)

	# top center: timer + score
	timer_label = _label("1:40", 30, Color.WHITE, hud_root)
	timer_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	timer_label.position = Vector2(-40, 10)
	timer_label.size = Vector2(80, 40)
	timer_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	score_label = _label("CT 0 : 0 T", 22, ORANGE, hud_root)
	score_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	score_label.position = Vector2(-90, 48)
	score_label.size = Vector2(180, 30)
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	# killfeed
	killfeed_box = VBoxContainer.new()
	killfeed_box.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	killfeed_box.position = Vector2(-360, 12)
	killfeed_box.size = Vector2(344, 200)
	killfeed_box.alignment = BoxContainer.ALIGNMENT_BEGIN
	killfeed_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(killfeed_box)

	# bottom left: hp / armor
	hp_label = _label("100", 44, Color.WHITE, hud_root)
	hp_label.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	hp_label.position = Vector2(24, -70)
	hp_label.size = Vector2(160, 56)
	armor_label = _label("ARMOR 0", 20, CYAN, hud_root)
	armor_label.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	armor_label.position = Vector2(24, -110)
	armor_label.size = Vector2(200, 30)

	# bottom right: weapon / ammo / money
	weapon_label = _label("USP-S", 20, ORANGE, hud_root)
	weapon_label.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	weapon_label.position = Vector2(-220, -120)
	weapon_label.size = Vector2(200, 28)
	weapon_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ammo_label = _label("12 / 100", 40, Color.WHITE, hud_root)
	ammo_label.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	ammo_label.position = Vector2(-220, -80)
	ammo_label.size = Vector2(200, 52)
	ammo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	money_label = _label("$800", 26, Color(0.5, 1.0, 0.5), hud_root)
	money_label.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	money_label.position = Vector2(-220, -40)
	money_label.size = Vector2(200, 34)
	money_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT

	# center message + banner
	message_label = _label("", 26, Color.WHITE, hud_root)
	message_label.set_anchors_preset(Control.PRESET_CENTER)
	message_label.position = Vector2(-300, 60)
	message_label.size = Vector2(600, 36)
	message_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner_label = _label("", 64, ORANGE, hud_root)
	banner_label.set_anchors_preset(Control.PRESET_CENTER)
	banner_label.position = Vector2(-400, -140)
	banner_label.size = Vector2(800, 90)
	banner_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_label = _label("", 20, Color(0.85, 0.85, 0.85), hud_root)
	hint_label.set_anchors_preset(Control.PRESET_CENTER)
	hint_label.position = Vector2(-300, 110)
	hint_label.size = Vector2(600, 30)
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	# bomb progress
	bomb_bar = ProgressBar.new()
	bomb_bar.set_anchors_preset(Control.PRESET_CENTER)
	bomb_bar.position = Vector2(-150, 150)
	bomb_bar.size = Vector2(300, 22)
	bomb_bar.min_value = 0
	bomb_bar.max_value = 1
	bomb_bar.value = 0
	bomb_bar.visible = false
	bomb_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(bomb_bar)
	bomb_label = _label("", 18, RED, hud_root)
	bomb_label.set_anchors_preset(Control.PRESET_CENTER)
	bomb_label.position = Vector2(-150, 176)
	bomb_label.size = Vector2(300, 26)
	bomb_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	# damage vignette
	vignette = ColorRect.new()
	vignette.color = Color(0.8, 0.05, 0.05, 0.0)
	vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(vignette)

	# scope overlay
	scope_rect = TextureRect.new()
	scope_rect.texture = load("res://assets/textures/scope.png")
	scope_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	scope_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	scope_rect.visible = false
	scope_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(scope_rect)

	_build_crosshair()


func _build_crosshair() -> void:
	var mk := func(pos: Vector2, size: Vector2) -> ColorRect:
		var r := ColorRect.new()
		r.color = Color(0.3, 1.0, 0.45)
		r.set_anchors_preset(Control.PRESET_CENTER)
		r.position = pos
		r.size = size
		r.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hud_root.add_child(r)
		return r
	# 4 lines: top, bottom, left, right (positions adjusted by spread)
	crosshair_parts.append(mk.call(Vector2(-1, -14), Vector2(2, 8)))   # top
	crosshair_parts.append(mk.call(Vector2(-1, 6), Vector2(2, 8)))     # bottom
	crosshair_parts.append(mk.call(Vector2(-14, -1), Vector2(8, 2)))   # left
	crosshair_parts.append(mk.call(Vector2(6, -1), Vector2(8, 2)))     # right
	# hitmarker (X shape)
	for i in range(4):
		var h := ColorRect.new()
		h.color = Color(1.0, 0.35, 0.25)
		h.set_anchors_preset(Control.PRESET_CENTER)
		h.size = Vector2(10, 2)
		h.pivot_offset = Vector2(5, 1)
		h.rotation = deg_to_rad(45 + i * 90)
		var ang := deg_to_rad(45 + i * 90)
		h.position = Vector2(cos(ang), sin(ang)) * 10 - Vector2(5, 1)
		h.visible = false
		h.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hud_root.add_child(h)
		hitmarker_parts.append(h)


func _process(delta: float) -> void:
	# crosshair spread animation
	var base := 6.0
	var offsets := [
		Vector2(-1, -base - spread_px), Vector2(-1, base + spread_px),
		Vector2(-base - spread_px, -1), Vector2(base + spread_px, -1),
	]
	for i in range(4):
		(crosshair_parts[i] as Control).position = offsets[i]
	# hitmarker fade
	if hitmarker_timer > 0:
		hitmarker_timer -= delta
		if hitmarker_timer <= 0:
			for h in hitmarker_parts:
				(h as Control).visible = false
	# vignette decay
	if vignette.color.a > 0:
		var c := vignette.color
		c.a = move_toward(c.a, 0.0, delta * 1.2)
		vignette.color = c


func flash_hitmarker(killed: bool) -> void:
	hitmarker_timer = 0.25
	for h in hitmarker_parts:
		var hc := h as ColorRect
		hc.color = Color(1.0, 0.2, 0.15) if killed else Color(1.0, 0.85, 0.3)
		hc.visible = true


func flash_damage() -> void:
	var c := vignette.color
	c.a = 0.45
	vignette.color = c


func set_scoped(on: bool) -> void:
	scope_rect.visible = on
	for p in crosshair_parts:
		(p as Control).visible = not on


func set_spread(px: float) -> void:
	spread_px = px


func add_killfeed(text: String, color: Color) -> void:
	var l := _label(text, 18, color, killfeed_box)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var tw := create_tween()
	tw.tween_interval(4.0)
	tw.tween_property(l, "modulate:a", 0.0, 0.5)
	tw.tween_callback(l.queue_free)


func show_banner(text: String, color: Color) -> void:
	banner_label.text = text
	banner_label.add_theme_color_override("font_color", color)


func set_message(text: String) -> void:
	message_label.text = text


func set_hint(text: String) -> void:
	hint_label.text = text


func set_bomb_progress(v: float, text: String) -> void:
	bomb_bar.visible = v > 0.0
	bomb_bar.value = v
	bomb_label.text = text
	bomb_label.visible = v > 0.0


func update_stats(hp: int, armor: int, mag: int, reserve: int, weapon_name: String, money: int) -> void:
	hp_label.text = str(hp)
	hp_label.add_theme_color_override("font_color", RED if hp <= 30 else Color.WHITE)
	armor_label.text = "ARMOR " + str(armor)
	ammo_label.text = str(mag) + " / " + str(reserve)
	weapon_label.text = weapon_name
	money_label.text = "$" + str(money)


func update_timer(seconds: float, planted: bool) -> void:
	if planted:
		timer_label.text = "BOMB " + str(int(ceil(seconds)))
		timer_label.add_theme_color_override("font_color", RED)
	else:
		var s := int(ceil(seconds))
		timer_label.text = str(s / 60) + ":" + "%02d" % (s % 60)
		timer_label.add_theme_color_override("font_color", Color.WHITE)


func update_score(ct: int, t: int) -> void:
	score_label.text = "CT " + str(ct) + " : " + str(t) + " T"


# ---------- menu ----------

func _menu_button(text: String, parent: Node) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(320, 54)
	b.add_theme_font_size_override("font_size", 24)
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_stylebox_override("normal", _style(Color(0.08, 0.1, 0.13, 0.85), ORANGE))
	b.add_theme_stylebox_override("hover", _style(Color(0.16, 0.18, 0.22, 0.95), ORANGE))
	b.add_theme_stylebox_override("pressed", _style(Color(0.94, 0.67, 0.16, 0.9), ORANGE))
	parent.add_child(b)
	return b


func _style(bg: Color, border: Color) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(2)
	s.set_corner_radius_all(6)
	s.content_margin_left = 16
	s.content_margin_right = 16
	s.content_margin_top = 10
	s.content_margin_bottom = 10
	return s


func _build_menu() -> void:
	menu_root = Control.new()
	menu_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(menu_root)

	var bg := TextureRect.new()
	bg.texture = load("res://assets/textures/menu_bg.png")
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_root.add_child(bg)

	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.45)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_root.add_child(dim)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	menu_root.add_child(center)

	var vbox := VBoxContainer.new()
	vbox.alignment = BoxContainer.ALIGNMENT_CENTER
	vbox.add_theme_constant_override("separation", 14)
	center.add_child(vbox)

	var title := _label("CS 2 JAVA", 84, ORANGE, vbox)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var sub := _label("TACTICAL FPS  •  GODOT 4", 22, Color.WHITE, vbox)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(1, 24)
	vbox.add_child(spacer)

	var play := _menu_button("▶  PLAY", vbox)
	play.pressed.connect(func() -> void: play_pressed.emit())
	var howto := _menu_button("HOW TO PLAY", vbox)
	howto.pressed.connect(func() -> void: howto_pressed.emit())
	var quit := _menu_button("QUIT", vbox)
	quit.pressed.connect(func() -> void: quit_pressed.emit())

	var ver := _label("v1.0  •  de_dust2java  •  buy with B  •  plant with E", 16, Color(0.8, 0.8, 0.8), vbox)
	ver.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	# how to play panel
	howto_panel = PanelContainer.new()
	howto_panel.set_anchors_preset(Control.PRESET_CENTER)
	howto_panel.position = Vector2(-320, -240)
	howto_panel.size = Vector2(640, 480)
	howto_panel.add_theme_stylebox_override("panel", _style(Color(0.05, 0.06, 0.08, 0.95), ORANGE))
	howto_panel.visible = false
	menu_root.add_child(howto_panel)
	var hv := VBoxContainer.new()
	hv.add_theme_constant_override("separation", 8)
	howto_panel.add_child(hv)
	_label("HOW TO PLAY", 30, ORANGE, hv)
	var lines := [
		"Goal: eliminate the 5 enemy bots or plant the bomb at site A / B.",
		"WASD — move   Mouse — look   LMB — shoot   RMB — aim / scope",
		"SHIFT — sprint   CTRL/C — crouch   SPACE — jump   R — reload",
		"1 / 2 / 3 — USP-S / AK-47 / AWP   B — buy menu   E — plant / defuse",
		"Headshots deal x4 damage. Kills earn $300. Round win: $3250.",
		"Plant the bomb at A or B (hold E), then defend it for 40 seconds.",
		"ESC — pause menu.  Radar (top-left) shows enemies and sites.",
	]
	for line in lines:
		var l := _label(line, 18, Color.WHITE, hv)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var close := _menu_button("CLOSE", hv)
	close.pressed.connect(func() -> void: howto_panel.visible = false)


func show_menu() -> void:
	menu_root.visible = true
	hud_root.visible = false
	buy_panel.visible = false
	pause_root.visible = false


func hide_menu() -> void:
	menu_root.visible = false
	hud_root.visible = true


# ---------- pause ----------

func _build_pause() -> void:
	pause_root = Control.new()
	pause_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	pause_root.visible = false
	add_child(pause_root)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.6)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	pause_root.add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	pause_root.add_child(center)
	var vbox := VBoxContainer.new()
	vbox.alignment = BoxContainer.ALIGNMENT_CENTER
	vbox.add_theme_constant_override("separation", 12)
	center.add_child(vbox)
	_label("PAUSED", 48, ORANGE, vbox).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var resume := _menu_button("RESUME", vbox)
	resume.pressed.connect(func() -> void: resume_pressed.emit())
	var tomenu := _menu_button("MAIN MENU", vbox)
	tomenu.pressed.connect(func() -> void: to_menu_pressed.emit())


func show_pause(on: bool) -> void:
	pause_root.visible = on


# ---------- buy menu ----------

func _build_buy_menu() -> void:
	buy_panel = PanelContainer.new()
	buy_panel.set_anchors_preset(Control.PRESET_CENTER)
	buy_panel.position = Vector2(-260, -300)
	buy_panel.size = Vector2(520, 600)
	buy_panel.add_theme_stylebox_override("panel", _style(Color(0.05, 0.06, 0.08, 0.95), ORANGE))
	buy_panel.visible = false
	add_child(buy_panel)
	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 10)
	buy_panel.add_child(vbox)
	_label("BUY MENU", 32, ORANGE, vbox)
	buy_money_label = _label("$800", 24, Color(0.5, 1.0, 0.5), vbox)
	var items := [
		["rifle", "AK-47 — $2500  (key 2)"],
		["awp", "AWP — $4750  (key 3)"],
		["armor", "KEVLAR + HELMET — $650"],
		["ammo", "FULL AMMO — $200"],
		["close", "CLOSE  (B)"],
	]
	for it in items:
		var b := _menu_button(it[1], vbox)
		var item_id: String = it[0]
		b.pressed.connect(func() -> void: buy_requested.emit(item_id))


func show_buy(on: bool) -> void:
	buy_panel.visible = on


func set_buy_money(money: int) -> void:
	buy_money_label.text = "$" + str(money)
