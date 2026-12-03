extends CharacterBody3D
## Enemy bot: patrols waypoints, hunts the player on sight/LOS, shoots in bursts.
## Headshots = hit above y+1.45 (x4 damage).

signal died(bot)

const GRAVITY := 22.0
const SPEED := 3.4
const CHASE_SPEED := 4.6
const VIEW_DIST := 48.0
const ATTACK_DIST := 32.0

var game = null  # untyped on purpose: cross-script access
var player = null
var waypoints: Array = []
var bot_name := "Bot"
var hp := 100
var dead := false

var state := "patrol"  # patrol / chase / attack / dead
var target_wp := 0
var last_known := Vector3.ZERO
var perceive_timer := 0.0
var burst_timer := 1.0
var burst_left := 0
var shot_timer := 0.0
var stuck_timer := 0.0
var last_pos := Vector3.ZERO
var flash_timer := 0.0

var body_parts: Array = []
var hp_label: Label3D
var gun_tip: Node3D
var flash_light: OmniLight3D


func setup(p_game: Node, p_player: Node3D, p_waypoints: Array, p_name: String) -> void:
	game = p_game
	player = p_player
	waypoints = p_waypoints
	bot_name = p_name
	target_wp = randi() % waypoints.size()


func _ready() -> void:
	collision_layer = 4
	collision_mask = 1 | 2
	floor_snap_length = 0.35
	add_to_group("bots")
	_build_body()


func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.8
	return m


func _part(parent: Node, pos: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = mat.duplicate()  # own copy: hit-flash must not leak to other parts
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	body_parts.append(mi)
	return mi


func _build_body() -> void:
	var col := CollisionShape3D.new()
	var shape := CapsuleShape3D.new()
	shape.radius = 0.35
	shape.height = 1.7
	col.shape = shape
	col.position = Vector3(0, 0.85, 0)
	add_child(col)

	var skin := _mat(Color(0.72, 0.55, 0.4))
	var shirt := _mat(Color(0.45, 0.38, 0.2))
	var pants := _mat(Color(0.25, 0.25, 0.3))
	var dark := _mat(Color(0.1, 0.1, 0.12))

	_part(self, Vector3(0, 1.15, 0), Vector3(0.55, 0.7, 0.3), shirt)      # torso
	_part(self, Vector3(0, 1.62, 0), Vector3(0.34, 0.34, 0.34), skin)     # head
	_part(self, Vector3(-0.14, 0.45, 0), Vector3(0.2, 0.9, 0.24), pants)  # legs
	_part(self, Vector3(0.14, 0.45, 0), Vector3(0.2, 0.9, 0.24), pants)
	_part(self, Vector3(-0.38, 1.15, 0), Vector3(0.16, 0.6, 0.2), shirt)  # arms
	_part(self, Vector3(0.38, 1.15, 0), Vector3(0.16, 0.6, 0.2), shirt)
	_part(self, Vector3(0.3, 1.25, -0.45), Vector3(0.08, 0.1, 0.7), dark) # gun

	gun_tip = Node3D.new()
	gun_tip.position = Vector3(0.3, 1.25, -0.85)
	add_child(gun_tip)

	flash_light = OmniLight3D.new()
	flash_light.light_color = Color(1.0, 0.75, 0.35)
	flash_light.light_energy = 0.0
	flash_light.omni_range = 7.0
	gun_tip.add_child(flash_light)

	hp_label = Label3D.new()
	hp_label.text = "100"
	hp_label.position = Vector3(0, 2.1, 0)
	hp_label.font_size = 96
	hp_label.modulate = Color(0.4, 1.0, 0.4)
	hp_label.outline_size = 16
	hp_label.outline_modulate = Color(0, 0, 0, 0.9)
	hp_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	hp_label.no_depth_test = true
	add_child(hp_label)


func _can_see_player() -> bool:
	if player == null or not player.alive:
		return false
	var to_player: Vector3 = player.global_position - global_position
	var dist := to_player.length()
	if dist > VIEW_DIST:
		return false
	if dist > 7.0:
		var fwd := -global_transform.basis.z
		if fwd.dot(to_player.normalized()) < 0.25:
			return false
	var from := global_position + Vector3(0, 1.5, 0)
	var to: Vector3 = player.global_position + Vector3(0, 1.3, 0)
	var query := PhysicsRayQueryParameters3D.create(from, to, 1 | 2)
	var result := get_world_3d().direct_space_state.intersect_ray(query)
	if result.is_empty():
		return false
	return result["collider"] == player


func _physics_process(delta: float) -> void:
	if dead or game == null or not game.is_playing():
		velocity = Vector3.ZERO
		return

	perceive_timer -= delta
	if perceive_timer <= 0:
		perceive_timer = 0.15
		if _can_see_player():
			last_known = player.global_position
			if state == "patrol":
				state = "chase"

	var move_target := Vector3.ZERO
	var speed := SPEED
	match state:
		"patrol":
			if waypoints.size() > 0:
				move_target = waypoints[target_wp]
				if global_position.distance_to(move_target) < 2.0:
					target_wp = randi() % waypoints.size()
		"chase":
			move_target = last_known
			speed = CHASE_SPEED
			if global_position.distance_to(last_known) < 2.0:
				state = "patrol"
			if _can_see_player() and global_position.distance_to(player.global_position) < ATTACK_DIST:
				state = "attack"
		"attack":
			move_target = player.global_position
			speed = CHASE_SPEED * 0.4
			if not _can_see_player():
				state = "chase"
			_handle_shooting(delta)

	if move_target != Vector3.ZERO:
		var dir := (move_target - global_position)
		dir.y = 0
		if dir.length() > 0.5:
			dir = dir.normalized()
			velocity.x = dir.x * speed
			velocity.z = dir.z * speed
			# face movement / player
			var look_at_pos: Vector3 = player.global_position if state != "patrol" else global_position + dir
			look_at_pos.y = global_position.y
			if global_position.distance_squared_to(look_at_pos) > 0.01:
				look_at(Vector3(look_at_pos.x, global_position.y, look_at_pos.z), Vector3.UP)
		else:
			velocity.x = 0
			velocity.z = 0
	else:
		velocity.x = 0
		velocity.z = 0

	if not is_on_floor():
		velocity.y -= GRAVITY * delta
	else:
		velocity.y = -0.5

	# stuck detection -> jump / new waypoint
	stuck_timer += delta
	if stuck_timer > 1.0:
		if global_position.distance_to(last_pos) < 0.4 and is_on_floor():
			velocity.y = 6.5
			if state == "patrol" and waypoints.size() > 0:
				target_wp = randi() % waypoints.size()
		last_pos = global_position
		stuck_timer = 0.0

	move_and_slide()

	# hit flash decay
	if flash_timer > 0:
		flash_timer -= delta
		if flash_timer <= 0:
			for part in body_parts:
				(part.mesh.material as StandardMaterial3D).albedo_color = part.get_meta("base_color")
	flash_light.light_energy = move_toward(flash_light.light_energy, 0.0, delta * 30.0)


func _handle_shooting(delta: float) -> void:
	burst_timer -= delta
	if burst_left <= 0 and burst_timer <= 0:
		burst_left = randi_range(3, 5)
		burst_timer = randf_range(0.9, 1.7)
	if burst_left > 0:
		shot_timer -= delta
		if shot_timer <= 0:
			shot_timer = 0.13
			burst_left -= 1
			_shoot_once()


func _shoot_once() -> void:
	if player == null or not player.alive:
		return
	game.play_sound("shot_bot", global_position, 0.0)
	flash_light.light_energy = 1.6
	var from := gun_tip.global_position
	var to_player: Vector3 = (player.global_position + Vector3(0, 1.2, 0)) - from
	var dist := to_player.length()
	var spread := clampf(dist * 0.012, 0.02, 0.12)
	var dir := to_player.normalized()
	dir += Vector3(randf_range(-spread, spread), randf_range(-spread, spread), randf_range(-spread, spread))
	dir = dir.normalized()
	var to := from + dir * 120.0
	var query := PhysicsRayQueryParameters3D.create(from, to, 1 | 2)
	var result := get_world_3d().direct_space_state.intersect_ray(query)
	var hit_pos := to
	if not result.is_empty():
		hit_pos = result["position"]
		if result["collider"] == player:
			player.take_damage(randf_range(7.0, 13.0), global_position)
	game.spawn_tracer(from, hit_pos)


func take_damage(amount: float, headshot: bool) -> bool:
	if dead:
		return false
	hp -= int(amount)
	hp_label.text = str(maxi(hp, 0))
	hp_label.modulate = Color(1.0, 0.35, 0.3) if hp < 40 else Color(0.4, 1.0, 0.4)
	# red flash
	flash_timer = 0.08
	for part in body_parts:
		if not part.has_meta("base_color"):
			part.set_meta("base_color", (part.mesh.material as StandardMaterial3D).albedo_color)
		(part.mesh.material as StandardMaterial3D).albedo_color = Color(1.0, 0.25, 0.2)
	if hp <= 0:
		_die()
		return true
	return false


func _die() -> void:
	dead = true
	state = "dead"
	set_collision_layer_value(4, false)
	set_collision_mask_value(1, false)
	hp_label.visible = false
	# fall over
	var tw := create_tween()
	tw.tween_property(self, "rotation:x", -PI / 2, 0.35)
	tw.tween_property(self, "position:y", position.y - 0.3, 0.35)
	died.emit(self)
