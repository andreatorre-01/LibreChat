import React from 'react';
import '@testing-library/jest-dom/extend-expect';
import { SkillsScope } from 'librechat-data-provider';
import { useForm, FormProvider } from 'react-hook-form';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TSkillSummary } from 'librechat-data-provider';
import type { AgentForm } from '~/common';
import { WorkspaceContext } from '~/components/Workspace/presentation';
import { installSentinelObserver, reachListEnd } from 'test/sentinel';
import SkillsDialog from '../SkillsDialog';

const mockFirst = makeSkill('first', 'first-skill');
const mockLast = makeSkill('last', 'last-skill');
let mockFail = false;

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => {
    const values: Record<string, string> = {
      com_ui_skills: 'Skills',
      com_ui_search_skills: 'Search skills...',
      com_ui_skills_dialog_description: 'Browse and add skills to your agent.',
      com_ui_skills_list_load_error: "Couldn't load your skills",
      com_ui_retry: 'Retry',
    };
    return values[key] ?? key;
  },
  useSkillActiveState: () => ({ isActive: (skill: TSkillSummary) => skill._id !== 'last' }),
  useHasAccess: () => true,
  useAuthContext: () => ({ user: { id: 'user-1' } }),
  useToolFavorites: () => ({
    favoriteKeys: new Set<string>(),
    toggle: jest.fn(),
  }),
}));

jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => ({}),
  useGetToolFavoritesQuery: () => ({ data: [] }),
  useSkillsInfiniteQuery: () => {
    const { useState } = jest.requireActual<typeof React>('react');
    const [page, show] = useState(1);
    const [failed, fail] = useState(false);
    return {
      data: {
        pages:
          page === 1
            ? [{ skills: [mockFirst] }]
            : [{ skills: [mockFirst] }, { skills: [mockFirst, mockLast] }],
      },
      hasNextPage: page === 1,
      isError: failed,
      error: failed ? new Error('Unavailable') : null,
      fetchNextPage: () => (mockFail ? fail(true) : show(2)),
      refetch: () => {
        fail(false);
        show(2);
      },
    };
  },
}));
jest.mock('~/components/Prompts', () => ({
  CategoryIcon: () => <span aria-hidden="true" />,
}));

jest.mock('~/components/Skills/dialogs', () => ({
  CreateSkillDialog: () => null,
}));

jest.mock('../CategoryFilter', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../ItemDialog/ItemDialog', () => ({
  __esModule: true,
  default: () => null,
}));

function makeSkill(id: string, name: string): TSkillSummary {
  return {
    _id: id,
    name,
    description: `${name} description`,
    author: 'user-1',
    authorName: 'E2E User',
    version: 1,
    source: 'inline',
    fileCount: 0,
    createdAt: '2026-07-24T00:00:00.000Z',
    updatedAt: '2026-07-24T00:00:00.000Z',
  };
}

function Library({
  picked = [],
  authoring = true,
  save = () => {},
}: {
  picked?: string[];
  authoring?: boolean;
  save?: (value: AgentForm) => void;
}) {
  const [open, setOpen] = React.useState(true);
  const form = useForm<AgentForm>({
    defaultValues: {
      skills: picked,
      skills_scope: SkillsScope.selected,
      skills_enabled: true,
      skill_authoring_enabled: authoring,
    },
  });
  return (
    <WorkspaceContext.Provider value>
      <FormProvider {...form}>
        <form onSubmit={form.handleSubmit(save)}>
          {open && <SkillsDialog open onOpenChange={setOpen} agentId="agent-1" />}
          <input type="submit" value="Save" />
        </form>
      </FormProvider>
    </WorkspaceContext.Provider>
  );
}

beforeEach(() => {
  installSentinelObserver();
  mockFail = false;
});

test('appends a page in order and ignores the repeated boundary skill', async () => {
  render(<Library />);
  expect(screen.queryByText('last-skill')).not.toBeInTheDocument();
  await reachListEnd();
  expect(screen.getAllByText(/^(first|last)-skill$/).map((el) => el.textContent)).toEqual([
    'first-skill',
    'last-skill',
  ]);
});

test('a failed search stays recoverable without an empty result', async () => {
  mockFail = true;
  render(<Library />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'last' } });
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your skills");
  expect(screen.queryByText('com_ui_no_results_found')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('last-skill')).toBeVisible();
});

test('retains a choice on an unloaded page in the draft when saving', async () => {
  let saved: AgentForm | undefined;
  render(
    <Library
      picked={['last']}
      save={(value) => {
        saved = value;
      }}
    />,
  );
  expect(screen.queryByText('last-skill')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('first-skill'));
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(saved?.skills).toEqual(['last', 'first']));
});

test.each([true, false])(
  'the first pick from Off keeps the authoring choice (%s)',
  async (authoring) => {
    let saved: AgentForm | undefined;
    render(
      <Library
        authoring={authoring}
        picked={['first', 'last']}
        save={(value) => {
          saved = value;
        }}
      />,
    );
    const off = screen.getByRole('radio', { name: 'com_ui_skills_mode_off' });
    fireEvent.click(off);
    const skill = await screen.findByText('first-skill');
    expect(off).toBeChecked();
    fireEvent.click(skill);
    expect(screen.getByRole('radio', { name: 'com_ui_skills_mode_selected' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(saved).toMatchObject({
        skills: ['first'],
        skills_scope: SkillsScope.selected,
        skills_enabled: true,
        skill_authoring_enabled: authoring,
      }),
    );
  },
);

test('Off clears authoring and re-enabling restores it without dropping choices', async () => {
  let saved: AgentForm | undefined;
  render(
    <Library
      picked={['first']}
      save={(value) => {
        saved = value;
      }}
    />,
  );
  fireEvent.click(screen.getByRole('radio', { name: 'com_ui_skills_mode_off' }));
  expect(screen.getByText('first-skill')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'com_ui_skills_mode_all' }));
  await reachListEnd();
  expect(screen.queryByText('last-skill')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(saved).toMatchObject({
      skills: ['first'],
      skills_scope: SkillsScope.all,
      skills_enabled: true,
      skill_authoring_enabled: true,
    }),
  );
});
