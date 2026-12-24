import 'package:kopees/kopees.dart';
import 'package:material_ui/material_ui.dart';

import 'demo.dart';

class Panel extends StatelessWidget {
  const Panel(this.demo, {super.key});

  final Demo demo;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final rows = [
      Text('Kopees Flutter', style: text.headlineMedium),
      Text('Drawn with Flutter widgets by the Kopees SDK ${KopeesClient.sdkVersion}.'),
      Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          FilledButton(onPressed: demo.launch, child: const Text('Launch onboarding')),
          OutlinedButton(onPressed: demo.check, child: const Text('Check setup')),
        ],
      ),
      const _Heading('Where the flow comes from'),
      _Choice(Server.values, demo.server, (each) => each.title, (each) => demo.change(() => demo.server = each)),
      if (demo.server == Server.custom) _Field('Address', demo.address, (text) => demo.change(() => demo.address = text)),
      _Field('Placement', demo.placement, (text) => demo.change(() => demo.placement = text)),
      Row(
        children: [
          Expanded(child: Text('User ID: ${demo.userId}')),
          TextButton(onPressed: demo.newPerson, child: const Text('New')),
        ],
      ),
      _Choice(Appearance.values, demo.appearance, (each) => each.title, (each) => demo.change(() => demo.appearance = each)),
      const _Heading('Templates, not counted in analytics'),
      for (final template in demo.templates)
        ListTile(contentPadding: EdgeInsets.zero, title: Text(template.name), onTap: () => demo.open(template)),
      if (demo.answers.isNotEmpty) const _Heading('Last answers'),
      for (final MapEntry(:key, :value) in demo.answers.entries) Text('$key: ${value is List ? value.join(', ') : value}'),
      if (demo.entries.isNotEmpty) const _Heading('Log'),
      for (final entry in demo.entries)
        Text(
          entry,
          style: text.bodySmall?.copyWith(fontFamily: 'Menlo', fontFamilyFallback: ['monospace']),
        ),
    ];
    return Scaffold(
      body: ListView.separated(
        padding: MediaQuery.paddingOf(context) + const EdgeInsets.all(20),
        itemCount: rows.length,
        itemBuilder: (_, index) => rows[index],
        separatorBuilder: (_, _) => const SizedBox(height: 10),
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Text(text, style: theme.textTheme.titleSmall?.copyWith(color: theme.colorScheme.primary)),
    );
  }
}

class _Field extends StatelessWidget {
  const _Field(this.label, this.value, this.onChanged);

  final String label;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => TextFormField(
    key: ValueKey(label),
    initialValue: value,
    onChanged: onChanged,
    autocorrect: false,
    decoration: InputDecoration(labelText: label, border: const OutlineInputBorder()),
  );
}

class _Choice<T> extends StatelessWidget {
  const _Choice(this.all, this.chosen, this.title, this.choose);

  final List<T> all;
  final T chosen;
  final String Function(T) title;
  final ValueChanged<T> choose;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 8,
    children: [for (final each in all) ChoiceChip(label: Text(title(each)), selected: each == chosen, onSelected: (_) => choose(each))],
  );
}
