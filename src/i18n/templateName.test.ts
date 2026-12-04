import { templateName } from './index';
import { en } from './en';
import { ru } from './ru';
import { uk } from './uk';

describe('templateName (plan 91, 1.8-72)', () => {
  it('names a template in the language asked for', () => {
    expect(templateName('writing_task', 'ru')).toBe('Письменное задание');
    expect(templateName('writing_task', 'en')).toBe('Writing task');
    expect(templateName('writing_task', 'uk')).toBe('Письмове завдання');
  });

  it('knows nothing of a template this build has no name for', () => {
    expect(templateName('brand_new', 'ru')).toBeNull();
    expect(templateName('toString', 'ru')).toBeNull();
  });

  it('every language names the same templates', () => {
    const codes = Object.keys(ru.templateName).sort();
    expect(Object.keys(en.templateName).sort()).toEqual(codes);
    expect(Object.keys(uk.templateName).sort()).toEqual(codes);
    expect(codes).toHaveLength(20);
  });
});
