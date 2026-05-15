## Objetivo

Garantir isolamento total entre organizações: nenhuma organização verá workflows do n8n nem instâncias do Evolution API de outra. O acesso só ocorre quando a própria organização cadastra suas credenciais.

## Diagnóstico

- **Evolution API**: já é por organização. Cada `evolution_instances` tem `base_url` + `api_key` próprios e RLS por `organization_id`. Não há fallback global. Está OK.
- **n8n**: hoje a edge function `n8n-workflows` usa secrets globais `N8N_BASE_URL` e `N8N_API_KEY`. Resultado: todas as organizações que abrem o Dashboard chamam a mesma instância n8n e veem os mesmos workflows/execuções. **É aqui que vaza.**

## Mudanças

### 1. Banco
- Nova tabela `public.n8n_integrations` (espelho de `zoho_integrations`):
  - `organization_id` (uuid, único)
  - `base_url` (text)
  - `api_key` (text)
  - `is_active` (bool, default true)
  - timestamps
- RLS:
  - SELECT: membros da organização
  - ALL: owner/admin da organização
  - Super admin via policies existentes (não exposto em UI)

### 2. Edge function `n8n-workflows`
- Remover o uso de `N8N_BASE_URL` / `N8N_API_KEY` do ambiente.
- Carregar `n8n_integrations` da `organization_id` recebida no body.
- Se não existir (ou `is_active=false`), responder `412 { error: "n8n_not_configured" }`.
- Todas as chamadas (`list workflows`, `executions`, `execute`, `update`, `delete`, `import`) usam a credencial da org.

### 3. UI
- Nova página/seção “Integração n8n” (similar a Zoho) acessível a owner/admin, em `/app/n8n` (ou aba dentro de Workflows).
  - Campos: Base URL, API Key, Ativa.
  - Botão “Testar conexão” → chama `n8n-workflows` com `operation: "ping"` (adicionar essa operação).
- Dashboard e páginas de workflows: quando a função retornar `n8n_not_configured`, exibir CTA “Configurar integração n8n” em vez de listas vazias/genéricas.

### 4. Logs de evento
- Registrar em `event_logs` quando uma org acessa workflows sem credenciais (auditoria).

## Detalhes técnicos

- Arquivos tocados:
  - `supabase/migrations/<novo>.sql` — cria `n8n_integrations`, RLS, índice único em `organization_id`.
  - `supabase/functions/n8n-workflows/index.ts` — substitui `Deno.env.get(...)` por busca em `n8n_integrations` usando o cliente admin já existente; novo helper `loadN8nCreds(orgId)`.
  - `src/pages/app/N8nIntegration.tsx` — formulário CRUD da integração.
  - `src/App.tsx` / sidebar — rota e item de menu “Integração n8n”.
  - `src/pages/app/Dashboard.tsx` — tratar resposta `n8n_not_configured` mostrando estado vazio com CTA.
  - `src/pages/admin/SystemEndpoints.tsx` — remover/atualizar texto que diz que `N8N_BASE_URL` é global; passa a ser apenas fallback de admin (ou removido).
- Os secrets `N8N_BASE_URL` / `N8N_API_KEY` permanecem no projeto (não dá pra apagar via UI), mas deixam de ser lidos pela função.

## Fora de escopo

- Migrar credenciais existentes do env para alguma org específica (cada cliente cadastra a sua).
- Mudanças no Evolution API (já isolado).
- Mudanças nos webhooks n8n (`N8N_TICKET_EVENT_TOKEN` continua global por design).