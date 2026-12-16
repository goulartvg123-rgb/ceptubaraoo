const CEP = (() => {
  const base = globalThis.CEP_CONFIG?.url || 'https://motfcjpncjqrkdwvxihw.supabase.co';
  const apikey = globalThis.CEP_CONFIG?.chavePublicavel || 'sb_publishable_mgfOXdvaWZVx8eEEXGlHVg_tr0PG3dl';
  const storageKey = 'cep_supabase_session';

  async function request(path, body, token) {
    const headers = { apikey };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      throw Object.assign(new Error(data?.message || data?.msg || data?.error_description || 'Falha de comunicação.'), {
        status: response.status
      });
    }
    return data;
  }

  function stored() {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function save(data) {
    if (!data?.access_token || !data?.refresh_token) throw new Error('Sessão inválida.');
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + data.expires_in
    };
    sessionStorage.setItem(storageKey, JSON.stringify(session));
    return session;
  }

  let refreshing;
  async function token() {
    const session = stored();
    if (!session?.access_token || !session?.refresh_token) return null;
    if (session.expires_at > Date.now() / 1000 + 60) return session.access_token;
    refreshing ??= request('/auth/v1/token?grant_type=refresh_token', {
      refresh_token: session.refresh_token
    }).then(data => {
      if (stored()?.refresh_token !== session.refresh_token) return null;
      return save(data).access_token;
    }).catch(error => {
      if ([400, 401, 403].includes(error.status) && stored()?.refresh_token === session.refresh_token) {
        sessionStorage.removeItem(storageKey);
        return null;
      }
      throw error;
    }).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function authenticated(path, body) {
    const access = await token();
    if (!access) throw Object.assign(new Error('Sessão encerrada. Entre novamente.'), { status: 401 });
    try {
      return await request(path, body, access);
    } catch (error) {
      if (error.status === 401 && stored()?.access_token === access) sessionStorage.removeItem(storageKey);
      throw error;
    }
  }

  return {
    login: async credentials => save(await request('/auth/v1/token?grant_type=password', credentials)),
    signup: (credentials, redirect) => request('/auth/v1/signup?redirect_to=' + encodeURIComponent(redirect), credentials),
    arquivo: async caminho => {
      const access = await token();
      if (!access) throw new Error('Sessão encerrada. Entre novamente.');
      const response = await fetch(caminho, { headers: { Authorization: 'Bearer ' + access }, cache: 'no-store' });
      if (!response.ok) throw Object.assign(
        new Error(response.status === 503 ? 'Arquivo privado indisponível neste ambiente.' : 'Acesso ao arquivo negado.'),
        { status: response.status });
      return response;
    },
    arquivoBase64: async arquivo => {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let texto = '';
      for (let i = 0; i < bytes.length; i += 8192) texto += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(texto);
    },
    baixarArquivo: (base64, tipo, nome) => {
      const bytes = Uint8Array.from(atob(base64), caractere => caractere.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
      const link = document.createElement('a');
      link.href = url;
      link.download = nome;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    user: () => authenticated('/auth/v1/user'),
    rpc: (name, body = {}) => authenticated('/rest/v1/rpc/' + name, body),
    logout: async () => {
      const session = stored();
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem('cep-bailey-ultima-simulacao');
      sessionStorage.removeItem('cep-bailey-cenario-inventario');
      if (session?.access_token) await request('/auth/v1/logout?scope=local', {}, session.access_token);
    }
  };
})();
