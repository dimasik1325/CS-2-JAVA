extends Control
## Circular radar: player in the center, bots as red dots, sites A/B, bomb.
## Rotates with the player's view direction.

var player_pos := Vector3.ZERO
var player_yaw := 0.0
var bot_positions: Array = []
var bomb_pos := Vector3.ZERO
var bomb_planted := false
var range_m := 55.0

const SITE_A := Vector2(-38, -28)
const SITE_B := Vector2(38, -28)


func update_radar(p_pos: Vector3, yaw: float, bots: Array, b_pos: Vector3, planted: bool) -> void:
	player_pos = p_pos
	player_yaw = yaw
	bot_positions = bots
	bomb_pos = b_pos
	bomb_planted = planted
	queue_redraw()


func _to_radar(world_pos: Vector3) -> Vector2:
	# rotate world so the player always faces up on the radar
	var rel := Vector2(world_pos.x - player_pos.x, world_pos.z - player_pos.z)
	var c := cos(player_yaw)
	var s := sin(player_yaw)
	var rot := Vector2(rel.x * c - rel.y * s, rel.x * s + rel.y * c)
	var r := size.x * 0.5 - 8.0
	var scale := r / range_m
	rot = rot * scale
	if rot.length() > r:
		rot = rot.normalized() * r
	return size * 0.5 + rot


func _draw() -> void:
	var center := size * 0.5
	var r := size.x * 0.5 - 2.0
	draw_circle(center, r, Color(0.02, 0.06, 0.03, 0.75))
	draw_arc(center, r, 0, TAU, 48, Color(0.3, 0.9, 0.4, 0.9), 2.0)
	draw_arc(center, r * 0.55, 0, TAU, 32, Color(0.3, 0.9, 0.4, 0.35), 1.0)
	# sites
	draw_circle(_to_radar(Vector3(SITE_A.x, 0, SITE_A.y)), 5, Color(1.0, 0.65, 0.15, 0.9))
	draw_circle(_to_radar(Vector3(SITE_B.x, 0, SITE_B.y)), 5, Color(0.35, 0.75, 1.0, 0.9))
	# bomb
	if bomb_planted:
		draw_circle(_to_radar(bomb_pos), 5, Color(1.0, 0.25, 0.2))
	# bots
	for b in bot_positions:
		draw_circle(_to_radar(b), 4, Color(1.0, 0.3, 0.25))
	# player arrow (radar rotates with the player, so it always points up)
	var dir := Vector2(0, -1)
	draw_colored_polygon(PackedVector2Array([
		center + dir * 9, center + Vector2(-dir.y, dir.x) * 5 - dir * 6,
		center - Vector2(-dir.y, dir.x) * 5 - dir * 6,
	]), Color(0.4, 0.85, 1.0))
