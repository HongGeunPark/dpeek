import { describe, expect, it } from 'vitest';
import { color, parseXaml, startTagLines, thick, Profile, Project, Renderer, renderPage, DEFAULT_OPTIONS, DEVICES, PROFILES } from '../src/index';

const NS = 'xmlns="http://xamarin.com/schemas/2014/forms" xmlns:x="http://schemas.microsoft.com/winfx/2009/xaml"';
const page = (body: string, res = '') => `<ContentPage ${NS} x:Class="App.P">${res}\n${body}\n</ContentPage>`;

function draw(xaml: string, extra: { path: string; text: string }[] = [], profile = new Profile()) {
  const p = new Project();
  p.load([{ path: 'P.xaml', text: xaml, mtime: 1 }, ...extra.map(f => ({ ...f, mtime: 1 }))]);
  const r = new Renderer(profile, p, { ...DEFAULT_OPTIONS });
  const res = renderPage(r, p.get('P.xaml')!, 320, 533);
  return { r, res, p };
}

describe('values', () => {
  it('reads Xamarin #AARRGGBB as alpha first', () => {
    expect(color('#80FF0000')).toBe('rgba(255,0,0,0.502)');
    expect(color('#F00')).toBe('#ff0000');
    expect(color('Default')).toBeNull();
    expect(color('red;background:url(x)')).toBeNull();
  });
  it('expands thickness', () => {
    expect(thick('8')).toEqual([8, 8, 8, 8]);
    expect(thick('8,4')).toEqual([8, 4, 8, 4]);
    expect(thick('1,2,3,4')).toEqual([1, 2, 3, 4]);
  });
});

describe('parse', () => {
  it('maps elements to the line of their start tag', () => {
    const src = '<A>\n  <!-- <X/> -->\n  <B\n    c="1"/>\n  <C/>\n</A>';
    expect(startTagLines(src)).toEqual([1, 3, 5]);
    const pf = parseXaml('t.xaml', src);
    const [a, b, c] = Array.from(pf.doc.getElementsByTagName('*'));
    expect([pf.lines.get(a), pf.lines.get(b), pf.lines.get(c)]).toEqual([1, 3, 5]);
  });
  it('knows where each element ends', () => {
    const src = '<A>\n  <B\n    c="1"/>\n  <C>\n    <D/>\n  </C>\n</A>';
    const pf = parseXaml('t.xaml', src);
    const [a, b, c, d] = Array.from(pf.doc.getElementsByTagName('*'));
    expect(pf.ranges.get(a)).toEqual({ s: 1, se: 1, es: 7, e: 7 });
    expect(pf.ranges.get(b)).toEqual({ s: 2, se: 3, es: 2, e: 3 });
    expect(pf.ranges.get(c)).toEqual({ s: 4, se: 4, es: 6, e: 6 });
    expect(pf.ranges.get(d)).toEqual({ s: 5, se: 5, es: 5, e: 5 });
  });
  it('reports XML errors instead of throwing', () => {
    expect(parseXaml('bad.xaml', '<A><B></A>').err).toBeTruthy();
  });
});

describe('profile', () => {
  it('takes defaults from the profile file and lets calibration override them', () => {
    const pr = new Profile();
    expect(pr.num('Grid.RowSpacing')).toBe(6);
    pr.set('Grid.RowSpacing', 10);
    expect(pr.num('Grid.RowSpacing')).toBe(10);
    expect(pr.source('Grid.RowSpacing')).toBe('user');
    pr.reset();
    expect(pr.num('Grid.RowSpacing')).toBe(6);
    expect(PROFILES['xf-android'].defaults['Button.MinHeight'].v).toBe(48);
  });
  it('ships the Zebra and Point Mobile device list', () => {
    expect(DEVICES.find(d => d.id === 'po-pm351')?.dp).toMatchObject({ w: 320, h: 533 });
    expect(DEVICES.some(d => d.brand === 'Zebra')).toBe(true);
  });
});

describe('render', () => {
  it('uses profile spacing for Grid and StackLayout', () => {
    const pr = new Profile(); pr.set('Grid.RowSpacing', 9); pr.set('StackLayout.Spacing', 3);
    const { res } = draw(page('<StackLayout><Grid x:Name="g"><Label Text="a"/></Grid></StackLayout>'), [], pr);
    const stack = res.screen!.querySelector('.x-stack') as HTMLElement;
    const grid = res.screen!.querySelector('.x-grid') as HTMLElement;
    expect(stack.style.gap).toBe('3px');
    expect(grid.style.rowGap).toBe('9px');
  });
  it('applies implicit styles, keyed styles and BasedOn, and records where each value came from', () => {
    const res = `<ContentPage.Resources><ResourceDictionary>
      <Style TargetType="Label"><Setter Property="TextColor" Value="Red"/></Style>
      <Style x:Key="Base" TargetType="Label"><Setter Property="FontSize" Value="20"/></Style>
      <Style x:Key="Big" TargetType="Label" BasedOn="{StaticResource Base}"><Setter Property="FontAttributes" Value="Bold"/></Style>
    </ResourceDictionary></ContentPage.Resources>`;
    const { r, res: out } = draw(page('<Label x:Name="t" Text="hi" Style="{StaticResource Big}"/>', res));
    const l = out.screen!.querySelector('.x-label') as HTMLElement;
    expect(l.style.fontSize).toBe('20px');
    expect(l.style.fontWeight).toBe('bold');
    expect(l.style.color).toBe('red');
    const m = r.meta.get(l)!;
    expect(m.O.TextColor).toBe('암시적 스타일');
    expect(m.O.FontSize).toBe('Style');
    expect(m.line).toBe(6);
  });
  it('shows bindings by name and keeps empty labels one line tall', () => {
    const { res } = draw(page('<StackLayout><Label Text="{Binding UserName}"/><Label x:Name="empty"/></StackLayout>'));
    const spans = Array.from(res.screen!.querySelectorAll('.x-label > span'));
    expect(spans[0].textContent).toBe('UserName');
    expect(spans[1].textContent).toBe('empty');
  });
  it('gives Entry its profile height and drops the underline when a background is set', () => {
    const pr = new Profile(); pr.set('Entry.Height', 50);
    const { res } = draw(page('<StackLayout><Entry Placeholder="a"/><Entry BackgroundColor="White"/></StackLayout>'), [], pr);
    const [a, b] = Array.from(res.screen!.querySelectorAll('.x-input')) as HTMLElement[];
    expect(a.style.height).toBe('50px');
    expect(a.classList.contains('ul')).toBe(true);
    expect(b.classList.contains('ul')).toBe(false);
  });
  it('draws user controls from their x:Class file and passes Text in', () => {
    const ctl = `<ContentView ${NS} x:Class="App.Controls.BigButton"><Button/></ContentView>`;
    const xaml = page('<local:BigButton xmlns:local="clr-namespace:App.Controls" Text="저장"/>');
    const { res } = draw(xaml, [{ path: 'Controls/BigButton.xaml', text: ctl }]);
    expect(res.screen!.querySelector('.x-button span')!.textContent).toBe('저장');
  });
  it('never turns XAML values into HTML', () => {
    const { res } = draw(page('<StackLayout><Label Text="&lt;img src=x onerror=alert(1)&gt;"/><Switch IsToggled="True" OnColor="red;background:url(x)"/></StackLayout>'));
    expect(res.screen!.querySelector('img')).toBeNull();
    expect(res.screen!.innerHTML).not.toContain('url(x)');
  });
  it('says what it cannot draw', () => {
    const { res } = draw(`<Application ${NS}><Application.Resources/></Application>`);
    expect(res.kind).toBe('none');
  });
});
