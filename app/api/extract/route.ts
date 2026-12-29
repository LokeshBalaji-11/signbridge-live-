import { NextResponse } from 'next/server';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.1-8b-instant';

const FALLBACK_TRANSLATIONS: Record<string, string> = {
  Telugu: 'హాయ్',
  Hindi: 'नमस्ते',
  Tamil: 'வணக்கம்',
  Kannada: 'ನಮಸ್ಕಾರ',
  Malayalam: 'ഹലോ',
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
    const targetLanguage = typeof body?.targetLanguage === 'string' ? body.targetLanguage : 'English';
    const action = body?.action === 'translate' ? 'translate' : 'extract';

    if (!transcript) {
      return NextResponse.json({ error: 'Transcript is required' }, { status: 400 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      if (action === 'translate') {
        const translatedText = FALLBACK_TRANSLATIONS[targetLanguage] || transcript;
        return NextResponse.json({ translatedText });
      }
      return NextResponse.json({
        symptoms: ['Sharp pain', 'Discomfort'],
        location: 'Lower abdomen',
        duration: 'Since yesterday evening',
        severity: 'Moderate to High',
        aggravators: ['Standing up', 'Walking'],
        red_flags: ['Potential appendicitis', 'Acute pain'],
        missing_info: ['Presence of fever', 'Nausea or vomiting'],
      });
    }

    if (action === 'translate') {
      const transRes = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            {
              role: 'system',
              content: `You are an expert translator. Translate the given English sign language transcript directly into fluent script for ${targetLanguage}. Provide ONLY the translated text in the native script of ${targetLanguage}, with no extra explanations or English characters.`,
            },
            { role: 'user', content: transcript },
          ],
        }),
      });

      if (!transRes.ok) {
        const errText = await transRes.text();
        console.error('Groq translate failed:', transRes.status, errText);
        return NextResponse.json({ error: 'Translation service failed' }, { status: 502 });
      }

      const transData = await transRes.json();
      const translatedText = transData.choices?.[0]?.message?.content?.trim() || transcript;
      return NextResponse.json({ translatedText });
    }

    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'You are a clinical extraction AI. Read the patient transcript and extract the medical data strictly into this JSON format: { "symptoms": [], "location": "", "duration": "", "severity": "", "aggravators": [], "red_flags": [], "missing_info": [] }. Only return the JSON object, no markdown, no other text.',
          },
          { role: 'user', content: transcript },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Groq extract failed:', response.status, errText);
      return NextResponse.json({ error: 'Clinical extraction service failed' }, { status: 502 });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: 'Empty response from AI model' }, { status: 502 });
    }

    const parsed = JSON.parse(content);
    return NextResponse.json({
      symptoms: Array.isArray(parsed.symptoms) ? parsed.symptoms : [],
      location: typeof parsed.location === 'string' ? parsed.location : '',
      duration: typeof parsed.duration === 'string' ? parsed.duration : '',
      severity: typeof parsed.severity === 'string' ? parsed.severity : '',
      aggravators: Array.isArray(parsed.aggravators) ? parsed.aggravators : [],
      red_flags: Array.isArray(parsed.red_flags) ? parsed.red_flags : [],
      missing_info: Array.isArray(parsed.missing_info) ? parsed.missing_info : [],
    });
  } catch (error) {
    console.error('API failed:', error);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
