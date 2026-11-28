import { FormEvent, useState } from 'react';
import { api, ApiError } from './api';

export function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/login', { method: 'POST', body: { username, password } });
      onLogin();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Слишком много попыток. Подождите минуту.'
          : err instanceof ApiError && err.status === 401
            ? 'Неверный логин или пароль.'
            : 'Не удалось войти.'
      );
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white outline-none focus:border-gray-500';
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-gray-800 rounded-lg p-6 flex flex-col gap-3 text-gray-100">
        <h1 className="text-lg font-semibold">♟ Chess Analyzer · админка</h1>
        <label className="flex flex-col gap-1 text-sm text-gray-400">
          Логин
          <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label className="flex flex-col gap-1 text-sm text-gray-400">
          Пароль
          <input
            className={field}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          disabled={busy || !username || !password}
          className="mt-2 py-2 rounded-md bg-green-700 hover:bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 font-medium"
        >
          Войти
        </button>
      </form>
    </div>
  );
}
