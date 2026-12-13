import { useEffect, useRef, useState } from 'react';
import type { useProjects } from '../hooks/useProjects';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { toProgramTaskProjectId } from '../services/projectUtils';
import type { useTasks } from '../hooks/useTasks';
import type { useTemplates } from '../hooks/useTemplates';
import type { usePrograms } from '../hooks/usePrograms';
import type { useNotes } from '../hooks/useNotes';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { SampleLot } from '../types';
import { saveSafetySnapshotNow } from '../services/autoBackup';
import ProjectList from '../components/projects/ProjectList';
import ProjectDetail, { type ProjectDetailTab } from '../components/projects/ProjectDetail';
import NewProjectModal, { buildMilestonesForTemplate } from '../components/projects/NewProjectModal';

interface ProjectsProps {
  projectsApi: ReturnType<typeof useProjects>;
  tasksApi: ReturnType<typeof useTasks>;
  templatesApi: ReturnType<typeof useTemplates>;
  programsApi: ReturnType<typeof usePrograms>;
  notesApi: ReturnType<typeof useNotes>;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  samples?: SampleLot[];
  onUnlinkProjectSamples?: (projectId: string) => void;
  focusProjectId?: string | null;
  focusProjectTab?: ProjectDetailTab | null;
  listSignal?: number;
  onFocusConsumed?: () => void;
}

export default function Projects({
  projectsApi,
  tasksApi,
  templatesApi,
  programsApi,
  notesApi,
  specFieldsApi,
  samples,
  onUnlinkProjectSamples,
  focusProjectId,
  focusProjectTab,
  listSignal = 0,
  onFocusConsumed
}: ProjectsProps) {
  const { projects, addProject, updateProject, updateMilestones, deleteProject, clearProgramFromProjects, reassignProgramForProjects } = projectsApi;
  const { tasks, addTask, updateTask, postponeTask, addSubTask, deleteTask, reassignTasksByProject } = tasksApi;
  const { categories, templates } = templatesApi;
  const { programs, addProgram, renameProgram, moveProgram, reorderProgram, deleteProgram } = programsApi;
  const { notes, saveNote, deleteNotesByProject } = notesApi;

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<ProjectDetailTab | undefined>(undefined);
  const [showNewProject, setShowNewProject] = useState(false);
  const prevListSignalRef = useRef(listSignal);

  // 從 Dashboard / 專案總表 / 搜尋跳進來時，直接打開對應專案與指定分頁。
  useEffect(() => {
    if (focusProjectId) {
      setSelectedProjectId(focusProjectId);
      setDetailInitialTab(focusProjectTab ?? 'SCHEDULE');
      onFocusConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusProjectId, focusProjectTab]);

  // 點側邊欄「專案」或 Dashboard「查看全部專案」時，退回專案列表（避免在初次掛載時蓋掉 focusProjectId）。
  useEffect(() => {
    if (listSignal !== prevListSignalRef.current) {
      prevListSignalRef.current = listSignal;
      setSelectedProjectId(null);
    }
  }, [listSignal]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  function handleDeleteProgram(programId: string, reassignToProgramId?: string) {
    if (reassignToProgramId && reassignToProgramId !== programId) {
      reassignTasksByProject(toProgramTaskProjectId(programId), toProgramTaskProjectId(reassignToProgramId));
      reassignProgramForProjects(programId, reassignToProgramId);
    } else {
      reassignTasksByProject(toProgramTaskProjectId(programId), DEFAULT_PROJECT_ID);
      clearProgramFromProjects(programId);
    }
    deleteProgram(programId);
  }

  function handleDeleteProject(id: string) {
    if (id === DEFAULT_PROJECT_ID) return;
    // 刪除專案前先自動留存一份今日快照供反悔
    saveSafetySnapshotNow();
    reassignTasksByProject(id, DEFAULT_PROJECT_ID);
    deleteNotesByProject(id);
    onUnlinkProjectSamples?.(id);
    deleteProject(id);
    setSelectedProjectId(null);
  }

  function handleCreate(input: {
    name: string;
    productLine: string;
    grade: string;
    notes: string;
    startDate: string;
    owner: string;
    appliedTemplateId: string;
    programId?: string;
  }) {
    const milestones = buildMilestonesForTemplate(templates, input.appliedTemplateId, input.startDate);
    const id = addProject({ ...input, milestones });
    setShowNewProject(false);
    setSelectedProjectId(id);
  }

  if (selectedProject) {
    return (
      <ProjectDetail
        project={selectedProject}
        allProjects={projects}
        programs={programs}
        onAddProgram={addProgram}
        onSelectProject={(id) => { setSelectedProjectId(id); }}
        onBack={() => setSelectedProjectId(null)}
        onDelete={handleDeleteProject}
        onUpdateProject={updateProject}
        onUpdateMilestones={updateMilestones}
        tasks={tasks}
        onAddTask={addTask}
        onChangeTask={(task) => updateTask(task.id, task)}
        onPostponeTask={postponeTask}
        onAddSubTask={addSubTask}
        onDeleteTask={deleteTask}
        notes={notes}
        onSaveNote={saveNote}
        specFields={specFieldsApi.fields}
        specSheets={specFieldsApi.sheets}
        linkedSampleCount={(samples ?? []).filter((s) => s.projectId === selectedProject.id).length}
        initialTab={detailInitialTab}
      />
    );
  }

  return (
    <>
      <ProjectList
        projects={projects}
        programs={programs}
        tasks={tasks}
        onOpen={(id, tab) => { setDetailInitialTab(tab ?? 'SCHEDULE'); setSelectedProjectId(id); }}
        onNewProject={() => setShowNewProject(true)}
        onUpdateProject={updateProject}
        onDelete={handleDeleteProject}
        onAddProgram={addProgram}
        onRenameProgram={renameProgram}
        onMoveProgram={moveProgram}
        onReorderProgram={reorderProgram}
        onDeleteProgram={handleDeleteProgram}
      />
      {showNewProject && (
        <NewProjectModal
          categories={categories}
          templates={templates}
          programs={programs}
          existingProjects={projects}
          onAddProgram={addProgram}
          onCancel={() => setShowNewProject(false)}
          onCreate={handleCreate}
        />
      )}
    </>
  );
}
