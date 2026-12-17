/** Styles and pieces shared by the panel's pages */

export const field = 'w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white outline-none focus:border-gray-500';
/** A field sized by its content (selects, the date) */
export const inline = field.replace('w-full ', '');
export const button = 'px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm';
export const primary = 'px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-sm font-medium text-white';

export const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="bg-red-900/30 border border-red-800 rounded-md p-3 text-sm text-red-200">{text}</div>;
}
