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
