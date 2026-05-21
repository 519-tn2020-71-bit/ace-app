// ================================================
//  AI Proxy — Supabase Edge Function
//  API 키는 서버(service role)에서만 DB 조회
//
//  배포: supabase functions deploy ai-proxy
// ================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }

  // Service role client — RLS를 우회하여 API 키 조회/저장 가능
  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    const body = await req.json();
    const { action } = body;

    // ── API 키 저장 (교사 비밀번호 검증 후) ──────────
    if (action === 'saveKey') {
      const { teacherPw, apiKey, apiType, apiModel } = body;

      const { data: pwRow } = await admin
        .from('settings').select('value').eq('key', '교사비밀번호').maybeSingle();

      if (!pwRow || String(pwRow.value) !== String(teacherPw)) {
        return json({ error: '비밀번호가 올바르지 않습니다.' }, 403);
      }

      await admin.from('settings').upsert([
        { key: 'API키',   value: apiKey   || '' },
        { key: 'API종류', value: apiType  || 'gemini' },
        { key: 'API모델', value: apiModel || '' },
        { key: 'API키설정', value: apiKey ? 'true' : '' },
      ], { onConflict: 'key' });

      return json({ success: true });
    }

    // ── AI 조언 생성 ──────────────────────────────
    const { apiType, model, prompt } = body;

    // API 키를 서버에서 직접 읽음 — 클라이언트에 노출 안 됨
    const { data: keyRow } = await admin
      .from('settings').select('value').eq('key', 'API키').maybeSingle();
    const apiKey = keyRow?.value || '';

    if (!apiKey) {
      return json({ error: 'API 키가 설정되지 않았습니다.\n교사 설정 탭에서 API 키를 저장해 주세요.' }, 400);
    }

    const resolvedType = apiType || 'gemini';
    let advice = '';

    // ── Gemini ──────────────────────────────────
    if (resolvedType === 'gemini') {
      const m   = model || 'gemini-2.0-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 1200, temperature: 0.7 },
          }),
        },
      );
      const j = await res.json();
      if (j.error) throw new Error(`Gemini 오류: ${j.error.message}`);
      advice = j.candidates[0].content.parts[0].text;

    // ── Claude ──────────────────────────────────
    } else if (resolvedType === 'claude') {
      const m   = model || 'claude-haiku-4-5-20251001';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: m,
          max_tokens: 1200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await res.json();
      if (j.error) throw new Error(`Claude 오류: ${j.error.message}`);
      advice = j.content[0].text;

    // ── OpenAI ──────────────────────────────────
    } else if (resolvedType === 'openai') {
      const m   = model || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: m,
          max_tokens: 1200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await res.json();
      if (j.error) throw new Error(`OpenAI 오류: ${j.error.message}`);
      advice = j.choices[0].message.content;

    // ── OpenRouter ───────────────────────────────
    } else if (resolvedType === 'openrouter') {
      const m   = model || 'openai/gpt-4o-mini';
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://519-tn2020-71-bit.github.io/ace-app/',
          'X-Title': '오늘의 우리조 에이스는?',
        },
        body: JSON.stringify({
          model: m,
          max_tokens: 1200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await res.json();
      if (j.error) throw new Error(`OpenRouter 오류: ${j.error.message}`);
      advice = j.choices[0].message.content;

    } else {
      throw new Error(`지원하지 않는 API 종류: ${resolvedType}`);
    }

    return json({ advice });

  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
