extends Node3D
## CS 2 JAVA — game manager: rounds, economy, bomb mode, bots, audio, effects.

const PlayerScript := preload("res://scripts/player.gd")
const BotScript := preload("res://scripts/bot.gd")
const MapBuilder := preload("res://scripts/map_builder.gd")
const HudScript := preload("res://scripts/hud.gd")

const BOT_NAMES := ["Viper", "Ghost", "Raptor", "Havoc", "Spectre"]
const ROUND_TIME := 100.0
const FREEZE_TIME := 4.0
const BOMB_TIME := 40.0
const PLANT_TIME := 3.2
const DEFUSE_TIME := 5.0
const KILL_REWARD := 300
const WIN_REWARD := 3250
const LOSE_REWARD := 1900

var state := "menu"  # menu / freeze / play / round_end / paused
var map_data: Dictionary = {}
var player  # player.gd instance (untyped on purpose)
var bots: Array = []
var hud  # hud.gd instance (untyped on purpose)

var money := 800
var score_ct := 0
var score_t := 0
var kills := 0
var deaths := 0
var round_timer := ROUND_TIME
var freeze_timer := 0.0
var round_end_timer := 0.0
var round_result := ""

var bomb_planted := false
var bomb_timer := 0.0
var bomb_pos := Vector3.ZERO
var plant_progress := 0.0
var defuse_progress := 0.0
var beep_timer := 0.0
var bomb_visual: Node3D = null

var sounds := {}
var music_player: AudioStreamPlayer
var menu_music_player: AudioStreamPlayer
var buy_key_was_down := false


func _ready() -> void:
	randomize()
	_load_sounds()
	map_data = MapBuilder.new().build(self)

	player = PlayerScript.new()
	player.game = self
	add_child(player)
	player.position = map_data["player_spawn"]
	player.died.connect(_on_player_died)
	player.hit_confirmed.connect(_on_hit_confirmed)
	player.shot_fired.connect(_on_player_shot)

	hud = HudScript.new()
	add_child(hud)
	hud.play_pressed.connect(start_game)
	hud.howto_pressed.connect(func() -> void: hud.howto_panel.visible = true)
	hud.quit_pressed.connect(func() -> void: get_tree().quit())
	hud.resume_pressed.connect(_on_resume)
	hud.to_menu_pressed.connect(_on_to_menu)
	hud.buy_requested.connect(_on_buy_requested)

	# music
	music_player = AudioStreamPlayer.new()
	music_player.stream = sounds["music_game"]
	music_player.volume_db = -10.0
	add_child(music_player)
	menu_music_player = AudioStreamPlayer.new()
	var menu_stream := load("res://assets/audio/menu_track.mp3") as AudioStreamMP3
	if menu_stream != null:
		menu_stream.loop = true
		menu_music_player.stream = menu_stream
	else:
		menu_music_player.stream = sounds["music_menu"]
	menu_music_player.volume_db = -8.0
	add_child(menu_music_player)

	hud.show_menu()
	menu_music_player.play()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _load_sounds() -> void:
	var names := [
		"shot_pistol", "shot_rifle", "shot_awp", "shot_bot", "reload", "dry_fire",
		"hit", "kill", "hurt", "death", "headshot", "step1", "step2", "beep",
		"explode", "round_win", "round_lose", "buy", "plant_done",
		"music_menu", "music_game",
	]
	for n in names:
		sounds[n] = load("res://assets/audio/" + n + ".wav")
	# loop music
	for n in ["music_menu", "music_game"]:
		var w := sounds[n] as AudioStreamWAV
		if w != null:
			w.loop_mode = AudioStreamWAV.LOOP_FORWARD
			w.loop_begin = 0
			w.loop_end = w.get_data().size() / 2


func is_playing() -> bool:
	return state == "play" or state == "freeze"


# ---------- audio / fx ----------

func play_sound(sound_name: String, pos: Vector3 = Vector3.INF, vol_db := 0.0) -> void:
	if not sounds.has(sound_name):
		return
	var stream = sounds[sound_name]
	if stream == null:
		return
	if pos == Vector3.INF:
		var p := AudioStreamPlayer.new()
		p.stream = stream
		p.volume_db = vol_db
		add_child(p)
		p.play()
		p.finished.connect(p.queue_free)
	else:
		var p3 := AudioStreamPlayer3D.new()
		p3.stream = stream
		p3.position = pos
		p3.volume_db = vol_db
		p3.unit_size = 4.0
		p3.max_distance = 90.0
		add_child(p3)
		p3.play()
		p3.finished.connect(p3.queue_free)


func spawn_tracer(from: Vector3, to: Vector3) -> void:
	var mesh_inst := MeshInstance3D.new()
	var im := ImmediateMesh.new()
	im.surface_begin(Mesh.PRIMITIVE_LINES)
	im.surface_add_vertex(from)
	im.surface_add_vertex(to)
	im.surface_end()
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1.0, 0.8, 0.3, 0.9)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	im.surface_set_material(0, mat)
	mesh_inst.mesh = im
	add_child(mesh_inst)
	var tw := create_tween()
	tw.tween_interval(0.07)
	tw.tween_property(mat, "albedo_color:a", 0.0, 0.08)
	tw.tween_callback(mesh_inst.queue_free)


func spawn_impact(pos: Vector3) -> void:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.06
	sm.height = 0.12
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1.0, 0.6, 0.2)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.5, 0.1)
	sm.material = mat
	mi.mesh = sm
	mi.position = pos
	add_child(mi)
	var tw := create_tween()
	tw.tween_property(mi, "scale", Vector3.ONE * 2.2, 0.18)
	tw.parallel().tween_property(mat, "albedo_color:a", 0.0, 0.18)
	tw.tween_callback(mi.queue_free)


# ---------- game flow ----------

func start_game() -> void:
	hud.hide_menu()
	hud.show_buy(false)
	menu_music_player.stop()
	music_player.play()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	money = 800
	score_ct = 0
	score_t = 0
	kills = 0
	deaths = 0
	player.owned = {"pistol": true, "rifle": false, "awp": false}
	player.armor = 0
	_start_round()


func _start_round() -> void:
	_clear_bots()
	_spawn_bots()
	player.reset_for_round(map_data["player_spawn"])
	bomb_planted = false
	plant_progress = 0.0
	defuse_progress = 0.0
	if bomb_visual != null:
		bomb_visual.queue_free()
		bomb_visual = null
	round_timer = ROUND_TIME
	freeze_timer = FREEZE_TIME
	state = "freeze"
	hud.show_banner("", Color.WHITE)
	hud.set_message("BUY PHASE — press B to open buy menu")
	hud.set_hint("WASD move  •  LMB shoot  •  E plant bomb at A/B")
	hud.set_bomb_progress(0.0, "")


func _spawn_bots() -> void:
	var spawns: Array = map_data["bot_spawns"]
	var waypoints: Array = map_data["waypoints"]
	for i in range(BOT_NAMES.size()):
		var bot := BotScript.new()
		bot.setup(self, player, waypoints, BOT_NAMES[i])
		add_child(bot)
		bot.position = spawns[i % spawns.size()]
		bot.died.connect(_on_bot_died)
		bots.append(bot)


func _clear_bots() -> void:
	for b in bots:
		b.queue_free()
	bots.clear()


func _end_round(player_won: bool, reason: String) -> void:
	if state == "round_end":
		return
	state = "round_end"
	round_end_timer = 4.0
	round_result = reason
	if player_won:
		score_ct += 1
		money += WIN_REWARD
		play_sound("round_win")
		hud.show_banner("ROUND WON", Color(0.5, 1.0, 0.5))
	else:
		score_t += 1
		money += LOSE_REWARD
		play_sound("round_lose")
		hud.show_banner("ROUND LOST", Color(1.0, 0.35, 0.3))
	hud.set_message(reason)
	hud.set_hint("")
	hud.set_bomb_progress(0.0, "")
	hud.update_score(score_ct, score_t)


func _on_player_died() -> void:
	deaths += 1
	if bomb_planted:
		_end_round(false, "You died after planting the bomb. Terrorists win.")
	else:
		_end_round(false, "You were eliminated. Terrorists win.")


func _on_bot_died(bot) -> void:
	money += KILL_REWARD
	kills += 1
	play_sound("kill")
	hud.add_killfeed("You  [AK]  " + bot.bot_name, Color(0.5, 1.0, 0.5))
	var alive_bots := 0
	for b in bots:
		if not b.dead:
			alive_bots += 1
	if alive_bots == 0:
		if bomb_planted:
			_end_round(true, "All terrorists eliminated — bomb defused by force.")
		else:
			_end_round(true, "All terrorists eliminated. Counter-Terrorists win.")


func _on_hit_confirmed(killed: bool, headshot: bool) -> void:
	hud.flash_hitmarker(killed)
	if killed and headshot:
		hud.add_killfeed("HEADSHOT!", Color(1.0, 0.8, 0.3))


func _on_player_shot(_weapon_id: String) -> void:
	hud.set_spread(14.0)


# ---------- buy menu ----------

func _on_buy_requested(item_id: String) -> void:
	if item_id == "close":
		hud.show_buy(false)
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		return
	var price := 0
	match item_id:
		"rifle":
			price = 2500
		"awp":
			price = 4750
		"armor":
			price = 650
		"ammo":
			price = 200
	if money < price:
		hud.set_message("Not enough money!")
		return
	money -= price
	match item_id:
		"rifle", "awp":
			player.buy_weapon(item_id)
			hud.set_message("Bought " + PlayerScript.WEAPONS[item_id]["name"])
		"armor":
			player.armor = 100
			hud.set_message("Bought Kevlar + Helmet")
		"ammo":
			player.give_ammo()
			hud.set_message("Bought full ammo")
	play_sound("buy")
	hud.set_buy_money(money)


# ---------- pause / menu ----------

func _on_resume() -> void:
	state = "play"
	hud.show_pause(false)
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _on_to_menu() -> void:
	state = "menu"
	hud.show_pause(false)
	hud.show_menu()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	music_player.stop()
	menu_music_player.play()
	_clear_bots()


# ---------- bomb ----------

func _current_site() -> String:
	var p: Vector3 = player.global_position
	if (map_data["site_a"] as AABB).has_point(p):
		return "A"
	if (map_data["site_b"] as AABB).has_point(p):
		return "B"
	return ""


func _plant_bomb() -> void:
	bomb_planted = true
	bomb_timer = BOMB_TIME
	bomb_pos = player.global_position
	plant_progress = 0.0
	play_sound("plant_done")
	hud.set_message("Bomb planted! Defend it!")
	# bomb visual: blinking box
	bomb_visual = Node3D.new()
	bomb_visual.position = bomb_pos + Vector3(0, 0.3, 0)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.4, 0.25, 0.3)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.15, 0.15, 0.15)
	bm.material = mat
	mi.mesh = bm
	bomb_visual.add_child(mi)
	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.2, 0.15)
	light.light_energy = 1.5
	light.omni_range = 6.0
	bomb_visual.add_child(light)
	add_child(bomb_visual)


func _explode_bomb() -> void:
	play_sound("explode", bomb_pos, 6.0)
	if bomb_visual != null:
		bomb_visual.queue_free()
		bomb_visual = null
	_end_round(false, "Bomb detonated. Terrorists win.")


# ---------- per-frame ----------

func _process(delta: float) -> void:
	if state == "menu":
		return

	# pause handling
	if state != "paused" and Input.is_physical_key_pressed(KEY_ESCAPE) and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		state = "paused"
		hud.show_pause(true)
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return
	if state == "paused":
		return

	# buy menu toggle (edge-detected)
	var b_down := Input.is_physical_key_pressed(KEY_B)
	if b_down and not buy_key_was_down:
		if not hud.buy_panel.visible:
			hud.set_buy_money(money)
			hud.show_buy(true)
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		else:
			hud.show_buy(false)
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	buy_key_was_down = b_down

	if state == "freeze":
		freeze_timer -= delta
		hud.update_timer(freeze_timer, false)
		if freeze_timer <= 0:
			state = "play"
			hud.set_message("GO GO GO!")
			hud.set_hint("")

	if state == "play":
		if not bomb_planted:
			round_timer -= delta
			hud.update_timer(round_timer, false)
			if round_timer <= 0:
				_end_round(false, "Time expired. Terrorists win.")
		else:
			bomb_timer -= delta
			hud.update_timer(bomb_timer, true)
			beep_timer -= delta
			if beep_timer <= 0:
				beep_timer = clampf(bomb_timer / BOMB_TIME, 0.15, 1.0)
				play_sound("beep", bomb_pos, 2.0)
			if bomb_visual != null:
				var l := bomb_visual.get_child(1) as OmniLight3D
				if l != null:
					l.light_energy = 1.5 if int(bomb_timer * 4) % 2 == 0 else 0.2
			if bomb_timer <= 0:
				_explode_bomb()

		# plant / defuse
		var site := _current_site()
		if not bomb_planted and site != "" and Input.is_physical_key_pressed(KEY_E):
			plant_progress += delta
			hud.set_bomb_progress(plant_progress / PLANT_TIME, "PLANTING AT " + site + "...")
			if plant_progress >= PLANT_TIME:
				_plant_bomb()
		elif bomb_planted and player.global_position.distance_to(bomb_pos) < 2.5 and Input.is_physical_key_pressed(KEY_E):
			defuse_progress += delta
			hud.set_bomb_progress(defuse_progress / DEFUSE_TIME, "DEFUSING...")
			if defuse_progress >= DEFUSE_TIME:
				_end_round(true, "Bomb defused. Counter-Terrorists win.")
		else:
			plant_progress = 0.0
			defuse_progress = 0.0
			if not bomb_planted:
				hud.set_bomb_progress(0.0, "")
			else:
				hud.set_bomb_progress(0.0, "")

	if state == "round_end":
		round_end_timer -= delta
		if round_end_timer <= 0:
			_start_round()

	# HUD refresh
	var w: Dictionary = PlayerScript.WEAPONS[player.current_weapon]
	var a: Array = player.ammo[player.current_weapon]
	hud.update_stats(player.hp, player.armor, a[0], a[1], w["name"], money)
	hud.update_score(score_ct, score_t)
	hud.set_spread(lerpf(6.0, 16.0, clampf(Vector2(player.velocity.x, player.velocity.z).length() / 7.0, 0.0, 1.0)))

	# radar
	var bot_pos: Array = []
	for b in bots:
		if not b.dead:
			bot_pos.append(b.global_position)
	hud.radar.update_radar(player.global_position, player.rotation.y, bot_pos, bomb_pos, bomb_planted)
