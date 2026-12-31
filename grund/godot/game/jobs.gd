## Work on other processor cores. Everything started here is also finished when the player quits in the middle of it.
class_name Jobs
extends RefCounted

static var _groups: Dictionary = {}
static var _tasks: Dictionary = {}

## runs f(i) for i < n and comes back when all are done; tell gets the share finished
static func each(f: Callable, n: int, tell: Callable = Callable()) -> void:
	var g: int = WorkerThreadPool.add_group_task(f, n)
	_groups[g] = true
	while not WorkerThreadPool.is_group_task_completed(g):
		if tell.is_valid():
			tell.call(WorkerThreadPool.get_group_processed_element_count(g) / float(n))
		await Engine.get_main_loop().process_frame
	WorkerThreadPool.wait_for_group_task_completion(g)
	_groups.erase(g)

static func one(f: Callable) -> int:
	var t: int = WorkerThreadPool.add_task(f)
	_tasks[t] = true
	return t

static func done(t: int) -> void:
	while not WorkerThreadPool.is_task_completed(t):
		await Engine.get_main_loop().process_frame
	WorkerThreadPool.wait_for_task_completion(t)
	_tasks.erase(t)

## workers may be waiting for the graphics server, so keep serving it until they are through
static func finish() -> void:
	_stop = true
	for g in _groups:
		while not WorkerThreadPool.is_group_task_completed(g):
			RenderingServer.force_sync()
			OS.delay_msec(2)
		WorkerThreadPool.wait_for_group_task_completion(g)
	for t in _tasks:
		while not WorkerThreadPool.is_task_completed(t):
			RenderingServer.force_sync()
			OS.delay_msec(2)
		WorkerThreadPool.wait_for_task_completion(t)
	_groups.clear()
	_tasks.clear()

## Shaders are being prepared: until then the engine draws with slow stand-ins, so the speed of the
## pictures says nothing about the computer.
static var preparing: bool = false
static var took: Array = [] ## how long that lasted, in milliseconds
static var _stop: bool = false

## Waits until the shaders for everything drawn so far are ready, but at most so many seconds.
static func calm(tree: SceneTree, most: float) -> void:
	if DisplayServer.get_name() == "headless":
		return
	if not preparing:
		_prepare(tree)
	var end: int = Time.get_ticks_msec() + int(most * 1000.0)
	while preparing and Time.get_ticks_msec() < end:
		await tree.process_frame

static func _prepare(tree: SceneTree) -> void:
	preparing = true
	var t0: int = Time.get_ticks_msec()
	var was: int = -1
	var same: int = 0
	while same < 2 and not _stop:
		for i in 3:
			await tree.process_frame
		var through: bool = await _through()
		var n: int = asked()
		same = same + 1 if through and n == was else 0
		was = n
	preparing = false
	took.append(Time.get_ticks_msec() - t0)

## shaders the engine has asked for so far
static func asked() -> int:
	var n: int = 0
	for k in [RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_CANVAS, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_MESH, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_SURFACE, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_DRAW, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_SPECIALIZATION]:
		n += RenderingServer.get_rendering_info(k)
	return n

## The engine works shaders off one after another in the places meant for unimportant tasks. When tasks of
## ours fill all of these places at the same time, nothing else can be running there or waiting before them.
static func _through() -> bool:
	var places: int = clampi(int(OS.get_processor_count() * float(ProjectSettings.get_setting("threading/worker_pool/low_priority_thread_ratio", 0.3))), 1, maxi(1, OS.get_processor_count() - 1))
	var here: Array = [0]
	var lock := Mutex.new()
	var f := func() -> void:
		lock.lock()
		here[0] += 1
		lock.unlock()
		var end: int = Time.get_ticks_msec() + 1000 # never blocks them for long
		while here[0] < places and not _stop and Time.get_ticks_msec() < end:
			OS.delay_msec(1)
		if here[0] < places: # the others are still busy: gives the place back
			lock.lock()
			here[0] -= 1
			lock.unlock()
	var all: Array = []
	for i in places:
		all.append(one(f))
	for t in all:
		await done(t)
	return here[0] >= places
