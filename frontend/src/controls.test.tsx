// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import {
  Button,
  IconButton,
  Input,
  LinkButton,
  RowButton,
  Segmented,
  Select,
  Tabs,
  TextArea,
  Tile,
} from './controls';

const PRESSED = 'button, input, select, textarea';

test('every control keeps the least height, the taller one below sm', () => {
  const { container } = render(
    <MemoryRouter>
      <Button>Save</Button>
      <Button tone="primary" className="w-full">
        Add
      </Button>
      <Button tone="danger">Remove</Button>
      <IconButton label="Close" />
      <LinkButton>Open</LinkButton>
      <Tile>Guest</Tile>
      <RowButton open={false}>Row</RowButton>
      <Segmented
        label="Range"
        value="day"
        options={[['day', 'Day'] as const]}
        onChange={() => {}}
      />
      <Tabs label="Details" tabs={[{ id: 'one', label: 'One', content: () => null }]} />
      <Input aria-label="Name" />
      <Input aria-label="Port" density="compact" />
      <Input aria-label="Share" density="small" />
      <Select aria-label="Kind" density="small" />
      <TextArea aria-label="Note" />
    </MemoryRouter>,
  );
  const controls = [...container.querySelectorAll(PRESSED)];
  expect(controls).toHaveLength(14);
  for (const control of controls) {
    const classes = control.className.split(' ');
    expect(classes, control.outerHTML).toContain('min-h-10');
    expect(classes, control.outerHTML).toContain('sm:min-h-8');
  }
});

test('a button of an icon alone is as wide as it is tall', () => {
  const { container } = render(<IconButton label="Close" />);
  const classes = container.querySelector('button')!.className.split(' ');
  expect(classes).toContain('min-w-10');
  expect(classes).toContain('sm:min-w-8');
});
