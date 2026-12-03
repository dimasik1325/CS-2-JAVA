extends CharacterBody3D
## First-person controller: movement, mouse look, 3 weapons (USP-S / AK-47 / AWP),
## ADS + AWP scope, recoil, reload, tracers, muzzle flash, procedural viewmodels.
## Optional Sketchfab GLB viewmodels: drop files into res://assets/models/
## (usp.glb / ak47.glb / awp.glb) and they will be used automatically.

signal died
signal shot_fired(weapon_id: String)
signal hit_confirmed(killed: bool, headshot: bool)
signal health_changed(hp: int, armor: int)
signal ammo_changed(mag: int, reserve: int)
signal weapon_changed(weapon_id: String)

const GRAVITY := 22.0
const WALK_SPEED := 5.2
const SPRINT_SPEED := 7.6
const CROUCH_SPEED := 2.6
const ADS_SPEED := 2.9
const JUMP_VELOCITY := 7.8
const MOUSE_SENS := 0.0022

const WEAPONS := {
	"pistol": {
		"name": "USP-S", "dmg": 34, "mag": 12, "reserve": 100,
		"fire_rate": 0.16, "auto": false, "reload": 1.6, "spread": 0.011,
		"recoil": 0.014, "price": 200, "sound": "shot_pistol", "scope": false,
	},
	"rifle": {
		"name": "AK-47", "dmg": 36, "mag": 30, "reserve": 90,
		"fire_rate": 0.10, "auto": true, "reload": 2.4, "spread": 0.02,
		"recoil": 0.022, "price": 2500, "sound": "shot_rifle", "scope": false,
	},
	"awp": {
		"name": "AWP", "dmg": 115, "mag": 5, "reserve": 30,
		"fire_rate": 1.45, "auto": false, "reload": 3.2, "spread": 0.0015,
		"recoil": 0.07, "price": 4750, "sound": "shot_awp", "scope": true,
	},
}
const WEAPON_ORDER := ["pistol", "rifle", "awp"]

var game = null  # set by main.gd (untyped on purpose: cross-script access)
var hp := 100
var armor := 0
var alive := true
var current_weapon := "pistol"
var owned := {"pistol": true, "rifle": false, "awp": false}
var ammo := {}  # weapon_id -> [mag, reserve]

var pitch := 0.0
var mouse_down := false
var fire_cooldown := 0.0
var reloading := false
var reload_timer := 0.0
var ads := false
var scoped := false
var recoil_offset := 0.0
var step_timer := 0.0
var step_alt := false
var bob_time := 0.0
var _trigger_pulled := false

var camera: Camera3D
var pivot: Node3D
var muzzle: Node3D
var flash_light: OmniLight3D
var flash_mesh: MeshInstance3D
var viewmodels := {}
var base_fov := 75.0


func _ready() -> void:
	collision_layer = 2
	collision_mask = 1 | 4
	floor_snap_length = 0.35
	for wid in WEAPON_ORDER:
		var w: Dictionary = WEAPONS[wid]
		ammo[wid] = [w["mag"], w["reserve"]]
	_build_body()
	_build_viewmodels()
	_switch_weapon("pistol", true)


func _build_body() -> void:
	var col := CollisionShape3D.new()
	var shape := CapsuleShape3D.new()
	shape.radius = 0.35
	shape.height = 1.7
	col.shape = shape
	col.position = Vector3(0, 0.85, 0)
	add_child(col)

	camera = Camera3D.new()
	camera.position = Vector3(0, 1.6, 0)
	camera.fov = base_fov
	camera.near = 0.05
	add_child(camera)

	pivot = Node3D.new()
	pivot.position = Vector3(0.22, -0.2, -0.45)
	camera.add_child(pivot)

	muzzle = Node3D.new()
	muzzle.position = Vector3(0, 0.02, -0.6)
	pivot.add_child(muzzle)

	flash_light = OmniLight3D.new()
	flash_light.light_color = Color(1.0, 0.75, 0.35)
	flash_light.light_energy = 0.0
	flash_light.omni_range = 9.0
	muzzle.add_child(flash_light)

	flash_mesh = MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.09
	sm.height = 0.18
	var fm := StandardMaterial3D.new()
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.albedo_color = Color(1.0, 0.8, 0.3)
	fm.emission_enabled = true
	fm.emission = Color(1.0, 0.7, 0.2)
	sm.material = fm
	flash_mesh.mesh = sm
	flash_mesh.visible = false
	muzzle.add_child(flash_mesh)


func _mat(color: Color, metallic := 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = 0.45
	return m


func _vbox(parent: Node, pos: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = mat
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	return mi


func _build_viewmodels() -> void:
	var dark := _mat(Color(0.12, 0.12, 0.14))
	var wood := _mat(Color(0.45, 0.28, 0.14), 0.1)
	var accent := _mat(Color(0.85, 0.55, 0.1), 0.3)

	# USP-S pistol
	var p := Node3D.new()
	_vbox(p, Vector3(0, 0, -0.1), Vector3(0.07, 0.09, 0.3), dark)
	_vbox(p, Vector3(0, -0.07, 0.02), Vector3(0.06, 0.14, 0.09), dark)
	_vbox(p, Vector3(0, 0.055, -0.22), Vector3(0.02, 0.02, 0.03), accent)
	p.visible = false
	pivot.add_child(p)
	viewmodels["pistol"] = p

	# AK-47
	var r := Node3D.new()
	_vbox(r, Vector3(0, 0, -0.15), Vector3(0.08, 0.1, 0.55), dark)
	_vbox(r, Vector3(0, 0.01, -0.55), Vector3(0.04, 0.04, 0.3), dark)
	_vbox(r, Vector3(0, -0.1, -0.05), Vector3(0.05, 0.16, 0.1), wood)
	_vbox(r, Vector3(0, -0.01, 0.2), Vector3(0.07, 0.08, 0.22), wood)
	_vbox(r, Vector3(0, 0.06, -0.1), Vector3(0.03, 0.03, 0.12), accent)
	r.visible = false
	pivot.add_child(r)
	viewmodels["rifle"] = r

	# AWP
	var a := Node3D.new()
	_vbox(a, Vector3(0, 0, -0.2), Vector3(0.07, 0.09, 0.5), dark)
	_vbox(a, Vector3(0, 0.01, -0.7), Vector3(0.035, 0.035, 0.45), dark)
	_vbox(a, Vector3(0, 0.09, -0.15), Vector3(0.05, 0.05, 0.2), dark)
	_vbox(a, Vector3(0, -0.09, 0.05), Vector3(0.06, 0.12, 0.09), dark)
	_vbox(a, Vector3(0, -0.01, 0.22), Vector3(0.06, 0.07, 0.18), wood)
	a.visible = false
	pivot.add_child(a)
	viewmodels["awp"] = a

	# Optional Sketchfab GLB replacements (assets/models/*.glb)
	var glb_paths := {
		"pistol": "res://assets/models/usp.glb",
		"rifle": "res://assets/models/ak47.glb",
		"awp": "res://assets/models/awp.glb",
	}
	for wid in WEAPON_ORDER:
		var path: String = glb_paths[wid]
		if ResourceLoader.exists(path):
			var packed := load(path) as PackedScene
			if packed != null:
				var inst := packed.instantiate()
				inst.scale = Vector3.ONE * 0.35
				inst.position = Vector3(0, -0.02, -0.1)
				viewmodels[wid].add_child(inst)


func _input(event: InputEvent) -> void:
	if not alive or game == null or not game.is_playing():
		return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		var mm := event as InputEventMouseMotion
		rotate_y(-mm.relative.x * MOUSE_SENS)
		pitch = clampf(pitch - mm.relative.y * MOUSE_SENS, -1.55, 1.55)
		camera.rotation.x = pitch
	if event is InputEventMouseButton and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			mouse_down = mb.pressed
			if mb.pressed:
				_trigger_pulled = true
		if mb.button_index == MOUSE_BUTTON_RIGHT:
			ads = mb.pressed
	if event is InputEventKey and event.pressed and not event.echo:
		var k := event as InputEventKey
		if k.keycode == KEY_R:
			start_reload()
		elif k.keycode == KEY_1:
			_switch_weapon("pistol")
		elif k.keycode == KEY_2:
			_switch_weapon("rifle")
		elif k.keycode == KEY_3:
			_switch_weapon("awp")


func _switch_weapon(wid: String, force := false) -> void:
	if not force and (wid == current_weapon or not owned[wid] or reloading):
		return
	current_weapon = wid
	reloading = false
	for key in viewmodels:
		viewmodels[key].visible = (key == wid)
	# muzzle offset per weapon
	var muzzle_z := {"pistol": -0.28, "rifle": -0.72, "awp": -0.95}
	muzzle.position = Vector3(0, 0.02, muzzle_z[wid])
	weapon_changed.emit(wid)
	_emit_ammo()


func _emit_ammo() -> void:
	var a: Array = ammo[current_weapon]
	ammo_changed.emit(a[0], a[1])


func start_reload() -> void:
	if reloading or not alive:
		return
	var w: Dictionary = WEAPONS[current_weapon]
	var a: Array = ammo[current_weapon]
	if a[0] >= w["mag"] or a[1] <= 0:
		return
	reloading = true
	reload_timer = w["reload"]
	game.play_sound("reload")


func _finish_reload() -> void:
	var w: Dictionary = WEAPONS[current_weapon]
	var a: Array = ammo[current_weapon]
	var need: int = w["mag"] - a[0]
	var take: int = mini(need, a[1])
	a[0] += take
	a[1] -= take
	reloading = false
	_emit_ammo()


func buy_weapon(wid: String) -> bool:
	if owned[wid]:
		return false
	owned[wid] = true
	var w: Dictionary = WEAPONS[wid]
	ammo[wid] = [w["mag"], w["reserve"]]
	return true


func give_ammo() -> void:
	for wid in WEAPON_ORDER:
		if owned[wid]:
			var w: Dictionary = WEAPONS[wid]
			ammo[wid][1] += w["reserve"]


func _physics_process(delta: float) -> void:
	if not alive:
		return
	if game != null and not game.is_playing():
		velocity = Vector3.ZERO
		return

	# --- movement ---
	var input_dir := Vector2.ZERO
	if Input.is_physical_key_pressed(KEY_W):
		input_dir.y -= 1
	if Input.is_physical_key_pressed(KEY_S):
		input_dir.y += 1
	if Input.is_physical_key_pressed(KEY_A):
		input_dir.x -= 1
	if Input.is_physical_key_pressed(KEY_D):
		input_dir.x += 1
	input_dir = input_dir.normalized()

	var sprinting := Input.is_physical_key_pressed(KEY_SHIFT) and input_dir.y < 0 and not ads
	var crouching := Input.is_physical_key_pressed(KEY_CTRL) or Input.is_physical_key_pressed(KEY_C)
	var speed := WALK_SPEED
	if crouching:
		speed = CROUCH_SPEED
	elif ads:
		speed = ADS_SPEED
	elif sprinting:
		speed = SPRINT_SPEED

	var dir := (transform.basis * Vector3(input_dir.x, 0, input_dir.y)).normalized()
	if dir.length() > 0.01:
		velocity.x = dir.x * speed
		velocity.z = dir.z * speed
	else:
		velocity.x = move_toward(velocity.x, 0, speed * 4 * delta)
		velocity.z = move_toward(velocity.z, 0, speed * 4 * delta)

	if not is_on_floor():
		velocity.y -= GRAVITY * delta
	elif Input.is_physical_key_pressed(KEY_SPACE):
		velocity.y = JUMP_VELOCITY

	move_and_slide()

	# footsteps + head bob
	var h_speed := Vector2(velocity.x, velocity.z).length()
	if is_on_floor() and h_speed > 1.0:
		step_timer -= delta * h_speed
		bob_time += delta * h_speed * 1.6
		if step_timer <= 0:
			step_timer = 2.4
			step_alt = not step_alt
			game.play_sound("step1" if step_alt else "step2", global_position, -8.0)
		pivot.position.y = -0.2 + sin(bob_time) * 0.012
	else:
		pivot.position.y = -0.2

	# --- weapon logic ---
	fire_cooldown -= delta
	if reloading:
		reload_timer -= delta
		pivot.rotation.x = sin(reload_timer * 6.0) * 0.15
		if reload_timer <= 0:
			pivot.rotation.x = 0
			_finish_reload()

	var w: Dictionary = WEAPONS[current_weapon]
	if mouse_down and fire_cooldown <= 0 and not reloading:
		if w["auto"] or _trigger_pulled:
			_fire(w)
			_trigger_pulled = false

	# ADS / scope
	var target_fov := base_fov
	scoped = false
	if ads:
		if w["scope"]:
			target_fov = 22.0
			scoped = true
		else:
			target_fov = 52.0
	camera.fov = lerpf(camera.fov, target_fov, delta * 12.0)
	if game != null:
		game.hud.set_scoped(scoped)

	# recoil recovery
	recoil_offset = move_toward(recoil_offset, 0.0, delta * 0.25)
	camera.rotation.x = pitch + recoil_offset
	pivot.position.z = -0.45 + recoil_offset * 0.6
	flash_light.light_energy = move_toward(flash_light.light_energy, 0.0, delta * 30.0)
	if flash_light.light_energy <= 0.01:
		flash_mesh.visible = false


func _fire(w: Dictionary) -> void:
	var a: Array = ammo[current_weapon]
	if a[0] <= 0:
		game.play_sound("dry_fire")
		fire_cooldown = 0.3
		mouse_down = false
		return
	a[0] -= 1
	fire_cooldown = w["fire_rate"]
	_emit_ammo()

	game.play_sound(w["sound"], global_position, 2.0)
	shot_fired.emit(current_weapon)

	# recoil
	recoil_offset += w["recoil"] * 0.6
	pitch = clampf(pitch + w["recoil"], -1.55, 1.55)
	rotate_y(randf_range(-w["recoil"], w["recoil"]) * 0.4)

	# muzzle flash
	flash_light.light_energy = 2.2
	flash_mesh.visible = true
	flash_mesh.scale = Vector3.ONE * randf_range(0.8, 1.4)

	# raycast
	var spread: float = w["spread"]
	if ads:
		spread *= 0.5
	if not is_on_floor():
		spread *= 2.0
	var from := camera.global_position
	var dir := -camera.global_transform.basis.z
	dir += camera.global_transform.basis.x * randf_range(-spread, spread)
	dir += camera.global_transform.basis.y * randf_range(-spread, spread)
	dir = dir.normalized()
	var to := from + dir * 250.0
	var query := PhysicsRayQueryParameters3D.create(from, to, 1 | 4)
	var result := get_world_3d().direct_space_state.intersect_ray(query)
	var hit_pos := to
	if not result.is_empty():
		hit_pos = result["position"]
		var collider = result["collider"]
		if collider != null and collider.is_in_group("bots"):
			var headshot: bool = hit_pos.y > collider.global_position.y + 1.45
			var dmg: float = w["dmg"] * (4.0 if headshot else 1.0)
			var killed: bool = collider.take_damage(dmg, headshot)
			hit_confirmed.emit(killed, headshot)
			game.play_sound("headshot" if headshot else "hit")
		else:
			game.spawn_impact(hit_pos)
	game.spawn_tracer(muzzle.global_position, hit_pos)


func take_damage(amount: float, from_pos: Vector3) -> void:
	if not alive:
		return
	var dmg := amount
	if armor > 0:
		var absorbed: float = minf(armor, dmg * 0.5)
		armor -= int(absorbed)
		dmg -= absorbed
	hp -= int(dmg)
	health_changed.emit(hp, armor)
	game.play_sound("hurt")
	game.hud.flash_damage()
	if hp <= 0:
		hp = 0
		alive = false
		game.play_sound("death")
		died.emit()


func reset_for_round(spawn: Vector3) -> void:
	global_position = spawn
	velocity = Vector3.ZERO
	rotation = Vector3.ZERO
	pitch = 0.0
	hp = 100
	armor = 0
	alive = true
	reloading = false
	mouse_down = false
	for wid in WEAPON_ORDER:
		if owned[wid]:
			var w: Dictionary = WEAPONS[wid]
			ammo[wid] = [w["mag"], w["reserve"]]
	_switch_weapon("pistol", true)
	health_changed.emit(hp, armor)
	_emit_ammo()
