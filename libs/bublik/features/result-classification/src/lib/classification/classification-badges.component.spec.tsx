/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import {
	RenderOptions,
	render as rtlRender,
	screen
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PropsWithChildren, ReactElement, ReactNode, forwardRef } from 'react';

import { TooltipProvider } from '@/shared/tailwind-ui';
import type { IssueRuleRef, ResultIssueRef } from '@/shared/types';

import {
	RESULT_CLASSIFICATION_META,
	RESULT_CLASSIFICATION_ORDER
} from './classification.constants';
import { categoryMeta } from './classification.utils';

// Icons do not resolve under vitest. The key chip draws the tracker link's
// icon; `SortArrow` is read at import time by the tailwind-ui barrel.
vi.mock('@/icons', () => {
	const icon = (name: string) => (props: Record<string, unknown>) =>
		<svg data-icon={name} {...props} />;

	return {
		ExternalLink: icon('ExternalLink'),
		SortArrow: icon('SortArrow')
	};
});

vi.mock('@/bublik/features/projects', () => {
	interface MockLinkProps {
		to: string | { pathname?: string };
		children: ReactNode;
	}

	return {
		LinkWithProject: forwardRef<
			HTMLAnchorElement,
			MockLinkProps & Record<string, unknown>
		>(({ to, children, ...props }, ref) => (
			<a ref={ref} href={typeof to === 'string' ? to : to.pathname} {...props}>
				{children}
			</a>
		))
	};
});

vi.mock('../classify/classify-button.container', () => ({
	ClassifyButton: ({ resultId }: { resultId: number }) => (
		<button data-testid="classify-trigger" data-result-id={resultId}>
			Classify
		</button>
	)
}));

const {
	CategoryBadgeList,
	ClassificationVerdict,
	ProjectBadge,
	ResultClassificationBadge,
	ResultIssueBadges
} = await import('./classification-badges.component');

const render = (ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) =>
	rtlRender(ui, {
		wrapper: (props: PropsWithChildren) => (
			<TooltipProvider delayDuration={0}>{props.children}</TooltipProvider>
		),
		...options
	});

let ruleId = 0;

function stamp(partial: Partial<ResultIssueRef> = {}): ResultIssueRef {
	return {
		issue_id: 1,
		issue_title: 'Issue',
		issue_state: 'open',
		bug_key: 'ref://JIRA/E2E-123',
		category: 'known-issue',
		expected: true,
		rule_id: ++ruleId,
		origin: 'import',
		...partial
	};
}

const keys = () => screen.getAllByText(/^E2E-/);

describe('ResultIssueBadges — closed issues', () => {
	it('strikes the key of a stamp whose issue is closed', () => {
		render(<ResultIssueBadges issues={[stamp({ issue_state: 'closed' })]} />);

		expect(keys()[0]).toHaveClass('line-through');
		expect(keys()[0]).toHaveAttribute('data-issue-state', 'closed');
	});

	it('leaves an open issue unstruck', () => {
		render(<ResultIssueBadges issues={[stamp()]} />);

		expect(keys()[0]).not.toHaveClass('line-through');
		expect(keys()[0]).not.toHaveAttribute('data-issue-state');
	});

	it('strikes only the closed issue when a result carries several', () => {
		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 1, bug_key: 'ref://JIRA/E2E-123' }),
					stamp({
						issue_id: 2,
						bug_key: 'ref://JIRA/E2E-140',
						issue_state: 'closed'
					})
				]}
			/>
		);

		expect(screen.getByText('E2E-123')).not.toHaveClass('line-through');
		expect(screen.getByText('E2E-140')).toHaveClass('line-through');
	});

	it('does not pair the strike with a hover underline', () => {
		render(<ResultIssueBadges issues={[stamp({ issue_state: 'closed' })]} />);

		expect(keys()[0].className).not.toMatch(/hover:underline/);
	});
});

describe('ResultIssueBadges — tracker link', () => {
	it('links the key out to the tracker when the stamp carries its URL', () => {
		const url = 'https://jira.example/browse/E2E-123';

		render(<ResultIssueBadges issues={[stamp({ bug_url: url })]} />);

		const link = screen.getByTestId('issue-bug-link');
		expect(link).toHaveAttribute('href', url);
		expect(link).toHaveAttribute('target', '_blank');
	});

	it('draws no tracker link when the key does not resolve', () => {
		render(<ResultIssueBadges issues={[stamp({ bug_url: null })]} />);

		expect(screen.queryByTestId('issue-bug-link')).not.toBeInTheDocument();
	});
});

describe('ResultIssueBadges — what the key chip reads', () => {
	it('names the tracker of a key that is only a number', () => {
		render(
			<ResultIssueBadges issues={[stamp({ bug_key: 'ref://BUGS/42' })]} />
		);

		expect(screen.getByTestId('issue-key-link')).toHaveTextContent('BUGS/42');
	});

	it('cuts a long tracker name rather than the number after it', () => {
		render(
			<ResultIssueBadges
				issues={[stamp({ bug_key: 'ref://A_LONG_TRACKER_NAME/299264' })]}
			/>
		);

		expect(screen.getByText('A_LONG_TRACKER_NAME')).toHaveClass('truncate');
		expect(screen.getByText('/299264')).toHaveClass('shrink-0');
	});

	it('names an issue with no key as one of Bublik, not as a bare id', async () => {
		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 1, issue_title: 'Link flaps', bug_key: null })
				]}
			/>
		);

		const chip = screen.getByTestId('issue-key-link');
		expect(chip).toHaveTextContent(/^BUBLIK\/1$/);
		expect(screen.queryByText('#1')).not.toBeInTheDocument();

		await userEvent.hover(chip);
		const tooltip = await screen.findByRole('tooltip');
		expect(tooltip).toHaveTextContent('Link flaps');
		expect(tooltip).toHaveTextContent('No tracker key linked to this issue.');
	});
});

describe('ClassificationVerdict — no chip, only the trigger', () => {
	it('draws no verdict chip on any kind of row', () => {
		const rows = [
			{ hasError: true, issues: [] },
			{ hasError: true, issues: [stamp()] },
			{ hasError: false, issues: [stamp()] }
		];

		for (const row of rows) {
			const { container, unmount } = render(
				<ClassificationVerdict {...row} resultId={42} />
			);

			expect(container.querySelectorAll('[data-effect]')).toHaveLength(0);
			expect(
				container.querySelector('[data-testid="result-untriaged"]')
			).toBeNull();

			unmount();
		}
	});

	it('leaves a read-only surface with nothing to draw', () => {
		for (const hasError of [true, false]) {
			const { container, unmount } = render(
				<ClassificationVerdict hasError={hasError} issues={[stamp()]} />
			);

			expect(container).toBeEmptyDOMElement();

			unmount();
		}
	});
});

describe('ClassificationVerdict — the Classify slot', () => {
	it('offers no trigger to a surface that passed no result', () => {
		render(<ClassificationVerdict hasError issues={[]} />);

		expect(screen.queryByTestId('classify-trigger')).not.toBeInTheDocument();
	});

	it('offers the trigger on a failure nobody has classified', () => {
		render(<ClassificationVerdict hasError issues={[]} resultId={42} />);

		expect(screen.getByTestId('classify-trigger')).toHaveAttribute(
			'data-result-id',
			'42'
		);
	});

	it('offers the trigger on a failure the rules already explain', () => {
		render(<ClassificationVerdict hasError issues={[stamp()]} resultId={42} />);

		expect(screen.getByTestId('classify-trigger')).toBeInTheDocument();
	});

	it('offers the trigger on a passing result that carries stamps', () => {
		render(
			<ClassificationVerdict
				hasError={false}
				issues={[stamp()]}
				resultId={42}
			/>
		);

		expect(screen.getByTestId('classify-trigger')).toBeInTheDocument();
	});

	it('renders nothing at all for a passing, unstamped result', () => {
		const { container } = render(
			<ClassificationVerdict hasError={false} issues={[]} resultId={42} />
		);

		expect(container).toBeEmptyDOMElement();
	});
});

describe('ClassificationVerdict — without its own Classify button', () => {
	it('keeps the chip of a classification that changed the count', () => {
		const { container } = render(
			<ClassificationVerdict
				hasError
				issues={[stamp({ issue_state: 'closed' })]}
				withClassify={false}
			/>
		);

		expect(
			container.querySelector('[data-classification="stale"]')
		).not.toBeNull();
		expect(screen.queryByTestId('classify-trigger')).not.toBeInTheDocument();
	});

	it('offers no trigger even when it is given the result', () => {
		render(
			<ClassificationVerdict
				hasError
				issues={[stamp()]}
				resultId={42}
				withClassify={false}
			/>
		);

		expect(screen.queryByTestId('classify-trigger')).not.toBeInTheDocument();
	});

	it('draws nothing when there is no chip to show', () => {
		const { container } = render(
			<ClassificationVerdict
				hasError
				issues={[]}
				resultId={42}
				withClassify={false}
			/>
		);

		expect(container).toBeEmptyDOMElement();
	});
});

describe('ResultIssueBadges — one line per issue', () => {
	it("puts each issue's chips in the columns rather than in a row of its own", () => {
		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 1, bug_key: 'ref://JIRA/E2E-1' }),
					stamp({ issue_id: 2, bug_key: 'ref://JIRA/E2E-12345' })
				]}
			/>
		);

		const rows = screen.getAllByTestId('result-issue-stamp');

		expect(rows).toHaveLength(2);
		for (const el of rows) expect(el).toHaveClass('contents');
	});

	it('collapses an issue matched by several rules onto one line', () => {
		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 7, category: 'env' }),
					stamp({ issue_id: 7, category: 'flaky' }),
					stamp({ issue_id: 7, category: 'to-investigate' })
				]}
			/>
		);

		const rows = screen.getAllByTestId('result-issue-stamp');

		expect(rows).toHaveLength(1);
		expect(rows[0]).toHaveAttribute('data-issue-id', '7');
		expect(keys()).toHaveLength(1);
		expect(rows[0].querySelectorAll('[data-category]')).toHaveLength(3);
	});

	it('keeps every category a filter control of its own', async () => {
		const onCategoryClick = vi.fn();

		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 7, category: 'env' }),
					stamp({ issue_id: 7, category: 'flaky' })
				]}
				selectedCategories={['env']}
				onCategoryClick={onCategoryClick}
			/>
		);

		const env = screen.getByText(categoryMeta('env').label);
		const flaky = screen.getByText(categoryMeta('flaky').label);

		expect(env.className).not.toBe(flaky.className);

		await userEvent.click(flaky);

		expect(onCategoryClick).toHaveBeenCalledWith('flaky');
	});

	it('outlines a selected chip in its own hue, never a house blue', () => {
		render(
			<ResultIssueBadges
				issues={[
					stamp({ issue_id: 7, category: 'product-defect' }),
					stamp({ issue_id: 7, category: 'to-investigate' })
				]}
				selectedCategories={['product-defect', 'to-investigate']}
				onCategoryClick={vi.fn()}
			/>
		);

		expect(
			screen.getByText(categoryMeta('product-defect').label).className
		).toContain('border-text-unexpected');
		expect(
			screen.getByText(categoryMeta('to-investigate').label).className
		).toContain('border-text-triage');
	});

	it('hints at the click before it happens, and only on real controls', () => {
		const { rerender } = render(
			<ResultIssueBadges
				issues={[stamp({ issue_id: 7, category: 'env' })]}
				onCategoryClick={vi.fn()}
			/>
		);

		expect(screen.getByText(categoryMeta('env').label).className).toContain(
			'hover:border-accent-env/40'
		);

		rerender(
			<ResultIssueBadges issues={[stamp({ issue_id: 7, category: 'env' })]} />
		);

		expect(screen.getByText(categoryMeta('env').label).className).not.toMatch(
			/hover:border-/
		);
	});

	it('renders nothing — not even its rule — when there are no stamps', () => {
		const { container } = render(
			<ResultIssueBadges issues={[]} withSeparator />
		);

		expect(container).toBeEmptyDOMElement();
	});
});

describe('ProjectBadge', () => {
	it('names the project it filters to', () => {
		render(<ProjectBadge name="tsf/net-drv" />);

		expect(screen.getByText('tsf/net-drv')).toHaveAttribute(
			'data-project-name',
			'tsf/net-drv'
		);
	});

	it('toggles the filter when clicked', async () => {
		const onClick = vi.fn();
		render(<ProjectBadge name="tsf/net-drv" onClick={onClick} />);

		await userEvent.click(screen.getByText('tsf/net-drv'));

		expect(onClick).toHaveBeenCalledOnce();
	});

	it('is inert where no filter is wired to it', () => {
		render(<ProjectBadge name="tsf/net-drv" />);

		expect(screen.getByText('tsf/net-drv')).not.toHaveAttribute(
			'type',
			'button'
		);
	});

	it('takes the button affordance once one is', () => {
		render(<ProjectBadge name="tsf/net-drv" onClick={vi.fn()} />);

		expect(screen.getByText('tsf/net-drv')).toHaveAttribute('type', 'button');
	});
});

describe('CategoryBadgeList', () => {
	// `categories` arrives as `(category, expected)` pairs. Deduping the pairs
	// themselves — or handing them to a `Set` — dedupes nothing, because every
	// pair is a fresh object: React then keys every badge `[object Object]` and
	// warns about duplicate keys.
	function refs(
		...pairs: [string, boolean | null][]
	): Pick<IssueRuleRef, 'category' | 'expected'>[] {
		return pairs.map(([category, expected]) => ({
			category: category as IssueRuleRef['category'],
			expected
		}));
	}

	it('renders one badge per distinct category', () => {
		render(
			<CategoryBadgeList
				categories={refs(['flaky', true], ['flaky', true], ['env', true])}
			/>
		);

		expect(screen.getAllByText(categoryMeta('flaky').label)).toHaveLength(1);
		expect(screen.getAllByText(categoryMeta('env').label)).toHaveLength(1);
	});

	it('collapses one category carried under two dispositions into one badge', () => {
		render(
			<CategoryBadgeList categories={refs(['flaky', true], ['flaky', false])} />
		);

		const badges = screen.getAllByText(categoryMeta('flaky').label);

		expect(badges).toHaveLength(1);
		// Neither rule wins, so the badge states no disposition at all.
		expect(badges[0]).not.toHaveAttribute('data-disposition');
	});

	it('carries the disposition through when the rules agree', () => {
		render(<CategoryBadgeList categories={refs(['known-issue', true])} />);

		expect(screen.getByText(categoryMeta('known-issue').label)).toHaveAttribute(
			'data-disposition',
			'expected'
		);
	});

	it('orders badges by CATEGORY_ORDER, not by arrival', () => {
		render(
			<CategoryBadgeList
				categories={refs(['flaky', true], ['product-defect', false])}
			/>
		);

		const rendered = screen
			.getAllByText(/.+/)
			.filter((node) => node.hasAttribute('data-category'))
			.map((node) => node.getAttribute('data-category'));

		expect(rendered).toEqual(['product-defect', 'flaky']);
	});

	it('renders nothing at all for an unclassified issue', () => {
		const { container } = render(<CategoryBadgeList categories={[]} />);

		expect(container).toBeEmptyDOMElement();
	});
});

describe('ResultClassificationBadge', () => {
	it.each(RESULT_CLASSIFICATION_ORDER)(
		'reads %s under its short label',
		(classification) => {
			render(<ResultClassificationBadge classification={classification} />);

			expect(
				screen.getByText(RESULT_CLASSIFICATION_META[classification].label)
			).toHaveAttribute('data-classification', classification);
		}
	);
});
