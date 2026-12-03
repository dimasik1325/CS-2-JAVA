extends RefCounted
## Builds the "de_dust2java" map from textured boxes: mid, A site, B site,
## crates, barrels, buildings and bot waypoints.

const TEX_SAND := "res://assets/textures/sand.png"
const TEX_CONCRETE := "res://assets/textures/concrete.png"
const TEX_BRICK := "res://assets/textures/brick.png"
const TEX_CRATE := "res://assets/textures/crate.png"
const TEX_METAL := "res://assets/textures/metal.png"
const TEX_FLOOR := "res://assets/textures/floor.png"


func _mat(tex_path: String, tile: float, tint := Color.WHITE) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = load(tex_path)
	m.albedo_color = tint
	m.uv1_scale = Vector3(tile, tile, tile)
	m.roughness = 0.95
	return m


func _box(parent: Node, pos: Vector3, size: Vector3, mat: Material, collide := true) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position = pos
	var mesh_inst := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = mat
	mesh_inst.mesh = mesh
	body.add_child(mesh_inst)
	if collide:
		var col := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		col.shape = shape
		body.add_child(col)
	parent.add_child(body)
	return body


func _cylinder(parent: Node, pos: Vector3, radius: float, height: float, mat: Material) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position = pos
	var mesh_inst := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.material = mat
	mesh_inst.mesh = mesh
	body.add_child(mesh_inst)
	var col := CollisionShape3D.new()
	var shape := CylinderShape3D.new()
	shape.radius = radius
	shape.height = height
	col.shape = shape
	body.add_child(col)
	parent.add_child(body)
	return body


func _label(parent: Node, text: String, pos: Vector3, color: Color, size := 256) -> void:
	var l := Label3D.new()
	l.text = text
	l.position = pos
	l.font_size = size
	l.modulate = color
	l.outline_size = 24
	l.outline_modulate = Color(0, 0, 0, 0.8)
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	parent.add_child(l)


func build(parent: Node) -> Dictionary:
	var sand := _mat(TEX_SAND, 0.25)
	var sand_dark := _mat(TEX_SAND, 0.25, Color(0.8, 0.72, 0.6))
	var concrete := _mat(TEX_CONCRETE, 0.2)
	var brick := _mat(TEX_BRICK, 0.2)
	var crate := _mat(TEX_CRATE, 1.0)
	var metal := _mat(TEX_METAL, 0.3)
	var floor_m := _mat(TEX_FLOOR, 0.12)

	# --- sky / light ---
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.22, 0.42, 0.72)
	sky_mat.sky_horizon_color = Color(0.88, 0.76, 0.58)
	sky_mat.ground_bottom_color = Color(0.45, 0.36, 0.24)
	sky_mat.ground_horizon_color = Color(0.88, 0.76, 0.58)
	sky_mat.sun_angle_max = 30.0
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.55
	world_env.environment = env
	parent.add_child(world_env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -35, 0)
	sun.light_energy = 1.15
	sun.light_color = Color(1.0, 0.94, 0.82)
	sun.shadow_enabled = true
	parent.add_child(sun)

	# --- ground + perimeter ---
	_box(parent, Vector3(0, -0.5, 0), Vector3(150, 1, 150), floor_m)
	_box(parent, Vector3(0, 3, -75), Vector3(150, 6, 2), brick)
	_box(parent, Vector3(0, 3, 75), Vector3(150, 6, 2), brick)
	_box(parent, Vector3(-75, 3, 0), Vector3(2, 6, 150), brick)
	_box(parent, Vector3(75, 3, 0), Vector3(2, 6, 150), brick)

	# --- mid walls with two door gaps ---
	for sx in [-7.0, 7.0]:
		_box(parent, Vector3(sx, 2.5, -29), Vector3(2, 5, 22), sand)
		_box(parent, Vector3(sx, 2.5, 0), Vector3(2, 5, 24), sand)
		_box(parent, Vector3(sx, 2.5, 29), Vector3(2, 5, 22), sand)
		# lintels above doors
		_box(parent, Vector3(sx, 4.25, -15), Vector3(2, 1.5, 6), sand_dark)
		_box(parent, Vector3(sx, 4.25, 15), Vector3(2, 1.5, 6), sand_dark)

	# --- side lanes ---
	for sx in [-55.0, 55.0]:
		_box(parent, Vector3(sx, 2.5, 10), Vector3(2, 5, 70), concrete)
		_box(parent, Vector3(sx, 2.5, -55), Vector3(2, 5, 30), concrete)

	# --- buildings / blocks ---
	var blocks := [
		[Vector3(-28, 3, 5), Vector3(12, 6, 12)],
		[Vector3(28, 3, 5), Vector3(12, 6, 12)],
		[Vector3(-28, 3, 35), Vector3(12, 6, 12)],
		[Vector3(28, 3, 35), Vector3(12, 6, 12)],
		[Vector3(-45, 3.5, -5), Vector3(10, 7, 10)],
		[Vector3(45, 3.5, -5), Vector3(10, 7, 10)],
		[Vector3(-15, 3, -45), Vector3(10, 6, 10)],
		[Vector3(15, 3, -45), Vector3(10, 6, 10)],
		[Vector3(-45, 2.5, 45), Vector3(10, 5, 10)],
		[Vector3(45, 2.5, 45), Vector3(10, 5, 10)],
	]
	for b in blocks:
		_box(parent, b[0], b[1], brick if randf() < 0.5 else concrete)

	# --- A site (west) ---
	_box(parent, Vector3(-38, 0.2, -28), Vector3(18, 0.4, 18), sand_dark)
	_box(parent, Vector3(-48, 2.5, -28), Vector3(2, 5, 20), sand)
	_box(parent, Vector3(-38, 2.5, -38), Vector3(20, 5, 2), sand)
	_box(parent, Vector3(-30, 2.5, -20), Vector3(2, 5, 8), sand)
	_label(parent, "A", Vector3(-38, 5.2, -28), Color(1.0, 0.65, 0.15), 320)

	# --- B site (east) ---
	_box(parent, Vector3(38, 0.2, -28), Vector3(18, 0.4, 18), sand_dark)
	_box(parent, Vector3(48, 2.5, -28), Vector3(2, 5, 20), sand)
	_box(parent, Vector3(38, 2.5, -38), Vector3(20, 5, 2), sand)
	_box(parent, Vector3(30, 2.5, -20), Vector3(2, 5, 8), sand)
	_label(parent, "B", Vector3(38, 5.2, -28), Color(0.35, 0.75, 1.0), 320)

	# --- crates ---
	var crate_spots := [
		Vector3(3, 0.6, 42), Vector3(-3, 0.6, 46), Vector3(3, 1.8, 42),
		Vector3(-2, 0.6, -46), Vector3(4, 0.6, -42),
		Vector3(-36, 0.6, -26), Vector3(-34, 0.6, -30), Vector3(-36, 1.8, -26),
		Vector3(36, 0.6, -26), Vector3(34, 0.6, -30), Vector3(36, 1.8, -26),
		Vector3(-12, 0.6, 8), Vector3(12, 0.6, -8), Vector3(-12, 0.6, -14),
		Vector3(20, 0.6, 18), Vector3(-20, 0.6, 18), Vector3(3, 0.6, -20),
		Vector3(-50, 0.6, 20), Vector3(50, 0.6, 20), Vector3(-18, 0.6, 38),
		Vector3(18, 0.6, 38), Vector3(-40, 0.6, -12), Vector3(40, 0.6, -12),
	]
	for c in crate_spots:
		_box(parent, c, Vector3(1.2, 1.2, 1.2), crate)

	# --- barrels ---
	var barrel_spots := [
		Vector3(-8, 0.55, -30), Vector3(8, 0.55, 30), Vector3(-42, 0.55, -32),
		Vector3(42, 0.55, -32), Vector3(-24, 0.55, -2), Vector3(24, 0.55, -2),
		Vector3(0, 0.55, 55), Vector3(0, 0.55, -55),
	]
	for bpos in barrel_spots:
		_cylinder(parent, bpos, 0.5, 1.1, metal)

	# --- CT / T spawn markers ---
	_label(parent, "CT", Vector3(0, 4.0, 58), Color(0.4, 0.8, 1.0), 200)
	_label(parent, "T", Vector3(0, 4.0, -58), Color(1.0, 0.5, 0.3), 200)

	var waypoints: Array[Vector3] = [
		Vector3(0, 0, 50), Vector3(0, 0, 30), Vector3(0, 0, 10),
		Vector3(0, 0, -10), Vector3(0, 0, -30), Vector3(0, 0, -50),
		Vector3(-15, 0, 20), Vector3(-15, 0, -5), Vector3(-25, 0, -20),
		Vector3(-38, 0, -28), Vector3(15, 0, 20), Vector3(15, 0, -5),
		Vector3(25, 0, -20), Vector3(38, 0, -28), Vector3(-45, 0, 0),
		Vector3(45, 0, 0), Vector3(-50, 0, 20), Vector3(50, 0, 20),
		Vector3(-30, 0, 40), Vector3(30, 0, 40), Vector3(-38, 0, -10),
		Vector3(38, 0, -10),
	]

	return {
		"waypoints": waypoints,
		"site_a": AABB(Vector3(-47, 0, -37), Vector3(18, 8, 18)),
		"site_b": AABB(Vector3(29, 0, -37), Vector3(18, 8, 18)),
		"player_spawn": Vector3(0, 1.0, 52),
		"bot_spawns": [
			Vector3(-4, 1.0, -52), Vector3(4, 1.0, -52), Vector3(0, 1.0, -56),
			Vector3(-8, 1.0, -48), Vector3(8, 1.0, -48),
		],
	}
