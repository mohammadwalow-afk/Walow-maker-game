extends Node3D
## level_loader.gd — يقرأ level.json المصدَّر من Walow Maker Game (Godot 4).
## 1) استورد level.glb وضعه في المشهد (الجدران والطرق والأرضيات).
## 2) ضع هذا السكربت على Node3D في نفس المشهد، وانسخ level.json إلى res://
## 3) في Inspector اربط أنواع المجسمات بمشاهدها، مثل:
##    "tree" -> res://tree.tscn   ،   "model:Soldier" -> res://soldier.tscn
## ملاحظة: يفترض أن هذه العقدة عند الأصل (0,0,0) بلا دوران.

@export_file("*.json") var level_path: String = "res://level.json"
@export var prop_scenes: Dictionary = {}
@export var spawn_cameras: bool = true


func _ready() -> void:
	var file := FileAccess.open(level_path, FileAccess.READ)
	if file == null:
		push_error("Cannot open: " + level_path)
		return
	var data: Variant = JSON.parse_string(file.get_as_text())
	if typeof(data) != TYPE_DICTIONARY:
		push_error("Invalid level file: " + level_path)
		return
	_spawn_props(data.get("props", []))
	if spawn_cameras:
		_spawn_cameras(data.get("cameras", []))


func _spawn_props(props: Array) -> void:
	for p in props:
		var scene: PackedScene = prop_scenes.get(p["type"])
		if scene == null:
			push_warning("No scene assigned for prop type: " + str(p["type"]))
			continue
		var node := scene.instantiate() as Node3D
		add_child(node)
		var pos: Array = p["position"]
		node.position = Vector3(pos[0], pos[1], pos[2])
		node.rotation.y = float(p["rotation_y"])
		node.scale = Vector3.ONE * float(p["scale"])


func _spawn_cameras(cams: Array) -> void:
	for c in cams:
		var cam := Camera3D.new()
		cam.name = str(c["name"]).validate_node_name()
		cam.fov = float(c["fov"])  # رأسي، مثل Camera3D في Godot
		add_child(cam)
		var pos: Array = c["position"]
		var tgt: Array = c["target"]
		cam.position = Vector3(pos[0], pos[1], pos[2])
		cam.look_at(Vector3(tgt[0], tgt[1], tgt[2]), Vector3.UP)
