import { useEffect, useState } from 'react';
import Sidebar from './components/layout/Sidebar';
import SearchModal from './components/search/SearchModal';
import type { ProjectDetailTab } from './components/projects/ProjectDetail';
import Dashboard from './views/Dashboard';
import Projects from './views/Projects';
import Tasks from './views/Tasks';
import Calendar from './views/Calendar';
import KnowledgeBase from './views/KnowledgeBase';
import Settings from './views/Settings';
import TemplateManager from './views/TemplateManager';
import Changelog from './views/Changelog';
import SpecMatrix from './views/SpecMatrix';
import Samples from './views/Samples';
import UserGuide from './views/UserGuide';
import { useProjects } from './hooks/useProjects';
import { useTemplates } from './hooks/useTemplates';
import { usePrograms } from './hooks/usePrograms';
import { useTasks } from './hooks/useTasks';
import { useNotes } from './hooks/useNotes';
import { useKnowledge } from './hooks/useKnowledge';
import { useSpecFields } from './hooks/useSpecFields';
import { useSamples } from './hooks/useSamples';
import { initAutoBackup } from './services/autoBackup';

export type ViewState = 'DASHBOARD' | 'PROJECTS' | 'TASKS' | 'CALENDAR' | 'KNOWLEDGE_BASE' | 'TEMPLATE_MANAGER' | 'SPEC_MATRIX' | 'SAMPLES' | 'USER_GUIDE' | 'CHANGELOG' | 'SETTINGS';

export default function App() {
  const [view, setView] = useState<ViewState>('DASHBOARD');
  const [focusProjectId, setFocusProjectId] = useState<string | null>(null);
  const [focusProjectTab, setFocusProjectTab] = useState<ProjectDetailTab | null>(null);
  const [projectsListSignal, setProjectsListSignal] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);

  const projectsApi = useProjects();
  const templatesApi = useTemplates();
  const programsApi = usePrograms();
  const tasksApi = useTasks();
  const notesApi = useNotes();
  const knowledgeApi = useKnowledge();
  const specFieldsApi = useSpecFields();
  const samplesApi = useSamples();

  function handleNavigate(nextView: ViewState) {
    if (nextView === 'PROJECTS') {
      setProjectsListSignal((n) => n + 1);
    }
    setView(nextView);
  }

  function openProject(projectId: string, initialTab?: ProjectDetailTab) {
    setFocusProjectId(projectId);
    setFocusProjectTab(initialTab ?? 'SCHEDULE');
    setView('PROJECTS');
  }

  // 自動備份：每日快照 + 備份資料夾監聽
  useEffect(() => initAutoBackup(), []);

  // Ctrl+K / Cmd+K 開啟搜尋
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <Sidebar currentView={view} onNavigate={handleNavigate} onOpenSearch={() => setSearchOpen(true)} />
      <main className="flex-1 min-w-0 p-6 lg:p-8">
        {view === 'DASHBOARD' && (
          <Dashboard
            tasksApi={tasksApi}
            projectsApi={projectsApi}
            programsApi={programsApi}
            onOpenProject={openProject}
            onOpenProjects={() => handleNavigate('PROJECTS')}
            onOpenTasks={() => setView('TASKS')}
          />
        )}
        {view === 'PROJECTS' && (
          <Projects
            projectsApi={projectsApi}
            tasksApi={tasksApi}
            templatesApi={templatesApi}
            programsApi={programsApi}
            notesApi={notesApi}
            specFieldsApi={specFieldsApi}
            samples={samplesApi.lots}
            onUnlinkProjectSamples={samplesApi.unlinkProject}
            focusProjectId={focusProjectId}
            focusProjectTab={focusProjectTab}
            listSignal={projectsListSignal}
            onFocusConsumed={() => { setFocusProjectId(null); setFocusProjectTab(null); }}
          />
        )}
        {view === 'TASKS' && <Tasks tasksApi={tasksApi} projectsApi={projectsApi} programsApi={programsApi} />}
        {view === 'CALENDAR' && <Calendar tasksApi={tasksApi} projectsApi={projectsApi} programsApi={programsApi} onNavigate={setView} onOpenProject={openProject} />}
        {view === 'KNOWLEDGE_BASE' && <KnowledgeBase knowledgeApi={knowledgeApi} />}
        {view === 'TEMPLATE_MANAGER' && <TemplateManager templatesApi={templatesApi} />}
        {view === 'SPEC_MATRIX' && (
          <SpecMatrix
            projectsApi={projectsApi}
            specFieldsApi={specFieldsApi}
            programsApi={programsApi}
            onOpenProject={openProject}
          />
        )}
        {view === 'SAMPLES' && (
          <Samples
            samplesApi={samplesApi}
            projectsApi={projectsApi}
            programsApi={programsApi}
            specFieldsApi={specFieldsApi}
            onOpenProject={openProject}
          />
        )}
        {view === 'USER_GUIDE' && <UserGuide onNavigate={handleNavigate} />}
        {view === 'CHANGELOG' && <Changelog />}
        {view === 'SETTINGS' && <Settings />}
      </main>

      {searchOpen && (
        <SearchModal
          projects={projectsApi.projects}
          programs={programsApi.programs}
          tasks={tasksApi.tasks}
          notes={notesApi.notes}
          knowledgeNotes={knowledgeApi.notes}
          knowledgeCategories={knowledgeApi.categories}
          samples={samplesApi.lots}
          onClose={() => setSearchOpen(false)}
          onNavigate={setView}
          onOpenProject={openProject}
        />
      )}
    </div>
  );
}
