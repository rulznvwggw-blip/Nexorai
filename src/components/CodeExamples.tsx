import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeExamplesProps {
  compact?: boolean;
}

function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/v1`;
  }
  return '/v1';
}

export function CodeExamples({ compact = false }: CodeExamplesProps) {
  const [lang, setLang] = useState<'js' | 'python' | 'curl'>('js');
  const [copied, setCopied] = useState(false);

  const baseUrl = useMemo(() => getApiBaseUrl(), []);

  const code = useMemo(() => {
    if (lang === 'js') {
      return `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${baseUrl}",
  apiKey: process.env.NEXORA_API_KEY, // sk-nexora-xxxxxxxx
});

const response = await client.chat.completions.create({
  model: "model-available-in-9router",
  messages: [{ role: "user", content: "Hello" }],
});

console.log(response.choices[0].message.content);`;
    }
    if (lang === 'python') {
      return `from openai import OpenAI
import os

client = OpenAI(
    base_url="${baseUrl}",
    api_key=os.environ["NEXORA_API_KEY"],  # sk-nexora-xxxxxxxx
)

response = client.chat.completions.create(
    model="model-available-in-9router",
    messages=[{"role": "user", "content": "Hello"}],
)

print(response.choices[0].message.content)`;
    }
    return `curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer sk-nexora-xxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "model-available-in-9router",
    "messages": [{"role": "user", "content": "Hello"}]
  }'`;
  }, [lang, baseUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#27272A]">
        <div className="flex items-center gap-1" role="tablist" aria-label="Code language">
          {[
            { id: 'js', label: 'JavaScript' },
            { id: 'python', label: 'Python' },
            { id: 'curl', label: 'cURL' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={lang === tab.id}
              onClick={() => setLang(tab.id as 'js' | 'python' | 'curl')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lang === tab.id
                  ? 'bg-[#27272A] text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          aria-label="Copy code example"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#06B6D4]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <pre
        className={`font-mono text-xs sm:text-[13px] leading-relaxed text-[#E4E4E7] overflow-x-auto ${
          compact ? 'p-4' : 'p-5'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
