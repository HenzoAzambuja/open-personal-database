import { X } from "lucide-react";
import type { Project, Tag } from "../../types/models";

interface NoteRelationsProps {
  projects: Project[];
  tags: Tag[];
  projectIds: string[];
  tagIds: string[];
  onAddProject: (projectId: string) => void;
  onAddTag: (tagId: string) => void;
  onRemoveProject: (projectId: string) => void;
  onRemoveTag: (tagId: string) => void;
}

export function NoteRelations({
  projects,
  tags,
  projectIds,
  tagIds,
  onAddProject,
  onAddTag,
  onRemoveProject,
  onRemoveTag,
}: NoteRelationsProps) {
  return (
    <div className="note-relations">
      <div className="relation-group">
        {projectIds.map((id) => {
          const project = projects.find((item) => item.id === id);
          return project ? <span className="relation-chip project-chip" key={id}>{project.name}<button aria-label={`Remover projeto ${project.name}`} onClick={() => onRemoveProject(id)}><X size={12} /></button></span> : null;
        })}
        <select aria-label="Associar projeto" value="" onChange={(event) => onAddProject(event.target.value)}>
          <option value="">+ Projeto</option>
          {projects.filter((project) => !projectIds.includes(project.id)).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </div>
      <div className="relation-group">
        {tagIds.map((id) => {
          const tag = tags.find((item) => item.id === id);
          return tag ? <span className="relation-chip tag-chip" key={id} style={{ borderColor: tag.color || undefined }}>{tag.name}<button aria-label={`Remover tag ${tag.name}`} onClick={() => onRemoveTag(id)}><X size={12} /></button></span> : null;
        })}
        <select aria-label="Associar tag" value="" onChange={(event) => onAddTag(event.target.value)}>
          <option value="">+ Tag</option>
          {tags.filter((tag) => !tagIds.includes(tag.id)).map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
      </div>
    </div>
  );
}
