import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../api/queryKeys';
import { fetchEmailSettings } from '../../api/emailSettingsApi';

/** "Exam View <no-reply@x.com>" → { name, email }. A bare address gives an empty name. */
const parseFrom = (from) => {
  const text = String(from || '').trim();
  const m = text.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
  return m ? { name: m[1].trim(), email: m[2].trim() } : { name: '', email: text };
};

/**
 * The email account the template composer offers under "Send from".
 * The portal sends through one mail server (Settings → Platform Settings → Integrations → Email), so there is
 * a single choice. Returns undefined when it can't be read (only Super Admins may read the mail settings),
 * which hides the field instead of showing a broken one. Shares the settings page's cached query.
 */
export function useEmailAccountChoices(enabled = true) {
  const { data } = useQuery({
    queryKey: queryKeys.integrations.email,
    queryFn: fetchEmailSettings,
    enabled,
    retry: false,
  });
  return useMemo(() => {
    if (!data) {return undefined;}
    const { name, email } = parseFrom(data.from);
    return [
      {
        key: '',
        label: email || data.user || 'Portal email',
        enabled: true,
        isDefault: true,
        fromEmail: email,
        fromName: name,
        aliases: [],
      },
    ];
  }, [data]);
}
