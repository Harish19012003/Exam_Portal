import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../api/queryKeys';
import {
  archiveCommunicationTemplate,
  createCommunicationTemplate,
  deleteCommunicationTemplate,
  fetchCommunicationTemplates,
  updateCommunicationTemplate,
} from '../../api/communicationTemplatesApi';

const NO_ROWS = [];

/** Server data + mutations for Settings → Communication Templates (React Query keeps tabs/pages cached). */
export function useCommunicationTemplates() {
  const queryClient = useQueryClient();
  const active = useQuery({
    queryKey: queryKeys.communicationTemplates.list(false),
    queryFn: () => fetchCommunicationTemplates({ archived: false }),
  });
  const trash = useQuery({
    queryKey: queryKeys.communicationTemplates.list(true),
    queryFn: () => fetchCommunicationTemplates({ archived: true }),
  });

  // A change can move a template between the two lists, so refresh both.
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.communicationTemplates.all }),
    [queryClient],
  );

  const save = useMutation({
    mutationFn: ({ id, draft }) => (id ? updateCommunicationTemplate(id, draft) : createCommunicationTemplate(draft)),
    onSuccess: refresh,
  });
  const archive = useMutation({
    mutationFn: ({ id, archived }) => archiveCommunicationTemplate(id, archived),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id) => deleteCommunicationTemplate(id),
    onSuccess: refresh,
  });

  return {
    activeQuery: active,
    trashQuery: trash,
    templates: active.data || NO_ROWS,
    trashed: trash.data || NO_ROWS,
    save: save.mutateAsync,
    archive: archive.mutateAsync,
    remove: remove.mutateAsync,
  };
}
