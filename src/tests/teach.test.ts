import { afterEach, describe, expect, it } from 'vitest'
import { linkKind, transcriptSections, youtubeId } from '@/ai/ingest/teach'
import { bestAnswer, excerpt, setCustomKnowledge } from '@/ai/knowledge'
import { understand } from '@/ai/intent'
import { evalSheet } from '@/ai/evaluate'

afterEach(() => setCustomKnowledge([]))
describe('teaching the AI', () => {
  it.each([['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s'], ['youtu.be/dQw4w9WgXcQ?si=abc'], ['https://m.youtube.com/shorts/dQw4w9WgXcQ'], ['https://youtube.com/live/dQw4w9WgXcQ']])('knows %s is a YouTube video', (u) => expect(youtubeId(u)).toBe('dQw4w9WgXcQ'))
  it('tells links apart', () => {
    expect(youtubeId('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(linkKind('https://github.com/owner/repo')?.kind).toBe('github')
    expect(linkKind('example.com/help')).toEqual({ kind: 'website', url: 'https://example.com/help' })
    expect(linkKind('hello')).toBeNull()
  })
  it('cleans a copied transcript and keeps the time', () => {
    const s = transcriptSections('Transcript\n0:00\nwelcome to the channel\n0:05\n[Music]\n0:0905 seconds\n3:10\nnow freeze the top row\n3:14 from the view tab')
    expect(s.map((x) => x.heading)).toEqual(['from 0:00', 'from 3:10'])
    expect(s[0].text).toContain('welcome to the channel'); expect(s[0].text).not.toMatch(/Music|0:0/)
    expect(s[1].text).toBe('now freeze the top row from the view tab')
  })
  it('reads subtitle files too', () => { expect(transcriptSections('WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nHello there\n')[0].text).toBe('Hello there') })
  it('answers with the part that matters', () => {
    const body = `${'We talk about many other things here. '.repeat(40)}Damaged toys are returned to the Bengaluru office within 7 days. ${'And then more talk follows after that. '.repeat(40)}`
    const e = excerpt(body, 'when are damaged toys returned?')
    expect(e.length).toBeLessThan(620); expect(e).toContain('within 7 days')
  })
  it('does not answer something else, or take over questions about the open sheet', () => {
    const entry = { id: 'c', title: 'Total discount policy', category: 'custom' as const, body: 'A total discount of 10% is given on bills above ₹5,000.', source: 'x' }
    expect(bestAnswer([entry], 'who won the match')).toBeUndefined()
    setCustomKnowledge([entry])
    expect(understand('what is the total Amount', { sheet: evalSheet() }).action?.id).not.toBe('explain_feature')
    expect(understand('what discount do we give?').params.entry).toBe('c')
  })
})
