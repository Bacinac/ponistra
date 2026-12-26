import { useState, type FormEvent } from 'react';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { useI18n } from '../i18n';
import {
  CLASSES,
  GROUPS,
  GUEST_NAME,
  OWNED,
  useIsos,
  useMachineWrite,
  useNetwork,
  useNetworks,
  useRecipes,
} from './api';
import type { GuestClass, Recipe, RecipeInput } from './contract';
import { Fact, Facts, Failure, Loaded } from './parts';
import { useFormats } from './words';
import { ResourceFields } from './Resources';
import { changeOf, draftOf } from './drafts';
import { Button, Input, Select, Tile } from '../controls';
import { LAN, VlanField } from './GuestNetwork';

/** A guest from a recipe: the catalogue by group first, then the chosen recipe's form; with
 * `preset`, that recipe's form at once. */
export function NewGuest({ onClose, preset }: { onClose: () => void; preset?: string }) {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const recipes = useRecipes();
  const [chosen, setRecipe] = useState<Recipe | null>(null);
  const recipe = chosen ?? recipes.data?.find((each) => each.id === preset) ?? null;
  return (
    <Modal wide heading={recipe ? recipe.title : t('machine.guest.new')} onClose={onClose}>
      {recipe ? (
        <RecipeForm
          recipe={recipe}
          back={preset ? undefined : () => setRecipe(null)}
          onClose={onClose}
        />
      ) : (
        <Loaded query={recipes}>
          {(list) => (
            <div className="flex flex-col gap-5">
              {GROUPS.map((group) => {
                const members = list.filter((each) => each.group === group);
                if (!members.length) return null;
                return (
                  <section
                    key={group}
                    aria-label={t(`machine.recipes.${group}`)}
                    className="flex flex-col gap-2"
                  >
                    <h3 className="text-sm font-semibold text-muted">
                      {t(`machine.recipes.${group}`)}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {members.map((each) => (
                        <Tile key={each.id} onClick={() => setRecipe(each)}>
                          <span className="font-medium">{each.title}</span>
                          {each.description && (
                            <span className="text-xs text-muted">{each.description}</span>
                          )}
                          <span className="text-xs text-muted">
                            {[
                              each.kind,
                              each.resources && format.space(each.resources.memory.limit),
                              each.resources && tCount('machine.cores', each.resources.cpu.cores),
                              each.disk,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <Opens recipe={each} />
                        </Tile>
                      ))}
                    </div>
                  </section>
                );
              })}
              <div className="flex justify-end">
                <Cancel />
              </div>
            </div>
          )}
        </Loaded>
      )}
    </Modal>
  );
}

/** What the recipe's firewall lets in from the guest's first start. */
function Opens({ recipe }: { recipe: Recipe }) {
  const { t } = useI18n();
  if (!recipe.open) return null;
  return (
    <span className="text-xs">
      {recipe.open === 'any' ? (
        t('machine.recipe.opensAll')
      ) : (
        <>
          {t('machine.recipe.opens')} <span className="font-mono">{recipe.open}</span>
        </>
      )}
    </span>
  );
}

const fits = (input: RecipeInput, value: string | undefined) => {
  const given = value?.trim() ?? '';
  if (!given) return input.default !== undefined;
  if (!input.pattern) return true;
  try {
    return new RegExp(`^(?:${input.pattern})$`).test(given);
  } catch {
    return true;
  }
};

const RECIPE_NETWORK = '';

/** A path's default names the guest's own folder with `{guest}`, which follows the name typed. */
const valueOf = (input: RecipeInput, given: string | undefined, name: string) =>
  given ??
  (input.type === 'path' && input.default ? input.default.replaceAll('{guest}', name) : '');

function RecipeForm({
  recipe,
  back,
  onClose,
}: {
  recipe: Recipe;
  back?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const networks = useNetworks();
  const isos = useIsos();
  const inputs = recipe.inputs ?? [];
  const machineNetwork = useNetwork();
  const bridged = machineNetwork.data?.config.bridge;
  const owned = recipe.group === OWNED;
  const [owner, setOwner] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GuestClass>(recipe.class);
  const held = draftOf(recipe.resources);
  const [draft, setDraft] = useState(held);
  const [disk, setDisk] = useState('');
  const [picked, setNetwork] = useState(RECIPE_NETWORK);
  // A recipe on the LAN goes, on a machine with no br0, to the first network the machine has.
  const unbridged = recipe.network === LAN && bridged === false;
  const fallback = unbridged ? networks.data?.[0]?.name : undefined;
  const network = unbridged && picked === RECIPE_NETWORK ? (fallback ?? RECIPE_NETWORK) : picked;
  const [vlan, setVlan] = useState('');
  const [given, setGiven] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      inputs
        .filter((input) => input.type === 'choice' && input.default)
        .map((input) => [input.name, input.default as string]),
    ),
  );
  const create = useMachineWrite(
    (api, body: object) => api.send('POST', '/v1/guests', body),
    onClose,
  );
  const valid =
    GUEST_NAME.test(name) &&
    (vlan === '' || (/^\d+$/.test(vlan) && Number(vlan) <= 4094)) &&
    !(unbridged && network === RECIPE_NETWORK) &&
    inputs.every((input) => fits(input, valueOf(input, given[input.name], name)));

  const resources = changeOf(held, draft);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    create.mutate({
      name,
      recipe: recipe.id,
      ...(kind !== recipe.class && { class: kind }),
      ...(resources && { resources }),
      ...(disk.trim() && { disk: disk.trim() }),
      ...(inputs.length > 0 && {
        inputs: Object.fromEntries(
          inputs
            .map((input) => [input, valueOf(input, given[input.name], name).trim()] as const)
            // An emptied path whose default is a folder leaves its disk out, which only "" says.
            .filter(([input, value]) => value || (input.type === 'path' && input.default))
            .map(([input, value]) => [input.name, value]),
        ),
      }),
      ...(owned && owner.trim() && { owner: owner.trim() }),
      ...(network !== RECIPE_NETWORK && { network }),
      ...(Number(vlan) > 0 && { vlan: Number(vlan) }),
    });
  };

  const text = (
    label: string,
    value: string,
    set: (value: string) => void,
    placeholder?: string,
  ) => (
    <Labelled label={label}>
      {(id) => (
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          onChange={(event) => set(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      )}
    </Labelled>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Labelled label={t('machine.guest.name')}>
        {(id) => (
          <Input
            id={id}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            maxLength={63}
            aria-invalid={name !== '' && !GUEST_NAME.test(name)}
          />
        )}
      </Labelled>
      {name !== '' && !GUEST_NAME.test(name) && (
        <p role="alert" className="-mt-2 text-xs text-danger">
          {t('machine.guest.nameRule')}
        </p>
      )}
      <Picker
        label={t('machine.guest.class')}
        value={kind}
        options={CLASSES.map((each) => [each, t(`machine.class.${each}`)] as const)}
        onChange={setKind}
      />
      <ResourceFields kind={recipe.kind} held={held} draft={draft} set={setDraft} />
      {text(t('machine.disk'), disk, setDisk, recipe.disk)}
      {!!recipe.volumes?.length && (
        <Facts>
          <Fact label="machine.guest.volumes">
            <span className="font-mono text-xs">
              {recipe.volumes.map((volume) => `${volume.path} ${volume.size}`).join(' · ')}
            </span>
          </Fact>
        </Facts>
      )}
      {inputs.map((input) => (
        <InputField
          key={input.name}
          input={input}
          value={valueOf(input, given[input.name], name)}
          set={(value) => setGiven({ ...given, [input.name]: value })}
          isos={isos.data?.map((iso) => iso.name) ?? []}
          ports={
            machineNetwork.data
              ? (machineNetwork.data.config.guest_ports ?? []).map((mac) => ({
                  mac,
                  name: machineNetwork.data.links?.find((link) => link.mac === mac)?.name ?? mac,
                }))
              : []
          }
        />
      ))}
      <Failure error={isos.error} />
      <Failure error={machineNetwork.error} />
      {owned && text(t('machine.guest.owner'), owner, setOwner)}
      <Opens recipe={recipe} />
      <div className="grid grid-cols-[1fr_8rem] gap-2">
        <Labelled label={t('machine.network')}>
          {(id) => (
            <Select id={id} value={network} onChange={(event) => setNetwork(event.target.value)}>
              {!unbridged && (
                <option value={RECIPE_NETWORK}>
                  {recipe.network
                    ? `${t('machine.network.recipe')} (${recipe.network})`
                    : t('machine.network.nat')}
                </option>
              )}
              {bridged && <option value={LAN}>{t('machine.network.lan')}</option>}
              {networks.data?.map((each) => (
                <option key={each.name} value={each.name}>
                  {each.name} ({each.type})
                  {each.name === fallback && ` · ${t('machine.network.noLan')}`}
                </option>
              ))}
            </Select>
          )}
        </Labelled>
        <VlanField
          network={network === RECIPE_NETWORK ? (recipe.network ?? '') : network}
          value={vlan}
          set={setVlan}
        />
      </div>
      <Failure error={networks.error} />
      <Failure error={create.error} />
      <div className="flex justify-between gap-2">
        {back ? <Button onClick={back}>{t('machine.recipes.back')}</Button> : <span />}
        <div className="flex gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || create.isPending}>
            {t('machine.guest.create')}
          </Button>
        </div>
      </div>
    </form>
  );
}

function InputField({
  input,
  value,
  set,
  isos,
  ports,
}: {
  input: RecipeInput;
  value: string;
  set: (value: string) => void;
  isos: string[];
  ports: { mac: string; name: string }[];
}) {
  const { t } = useI18n();
  const choices =
    input.type === 'iso'
      ? isos.map((name) => [name, name] as const)
      : input.type === 'port'
        ? ports.map((port) => [port.name, `${port.name} (${port.mac})`] as const)
        : input.type === 'choice'
          ? (input.options ?? []).map((option) => [option.value, option.title] as const)
          : null;
  const prompt = {
    iso: choices?.length ? 'machine.iso.choose' : 'machine.iso.none',
    port: choices?.length ? 'machine.port.choose' : 'machine.port.none',
    choice: 'machine.choice.choose',
  } as const;
  return (
    <Labelled label={input.title}>
      {(id) =>
        choices ? (
          <Select id={id} value={value} onChange={(event) => set(event.target.value)}>
            {!(input.type === 'choice' && input.default) && (
              <option value="" disabled={input.default === undefined}>
                {t(prompt[input.type as keyof typeof prompt])}
              </option>
            )}
            {choices.map(([choice, label]) => (
              <option key={choice} value={choice}>
                {label}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            id={id}
            type={input.type === 'secret' ? 'password' : 'text'}
            value={value}
            placeholder={input.type === 'path' ? '/' : input.default}
            onChange={(event) => set(event.target.value)}
            maxLength={1024}
            autoComplete={input.type === 'secret' ? 'new-password' : 'off'}
            spellCheck={false}
            aria-invalid={value !== '' && !fits(input, value)}
          />
        )
      }
    </Labelled>
  );
}
