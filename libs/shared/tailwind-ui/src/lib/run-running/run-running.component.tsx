import { Icon } from '../icon';

function RunRunning() {
	return (
		<div className="flex gap-4">
			<Icon name="TriangleExclamationMark" size={48} className="text-primary" />
			<div>
				<h1 className="text-2xl font-bold">Run is in progress</h1>
				<p className="mt-1 text-xl">
					This log has not been published yet. The page is refreshed while the
					run is going, the log appears here once it is published.
				</p>
			</div>
		</div>
	);
}

export { RunRunning };
