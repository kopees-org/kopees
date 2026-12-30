import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  ELEMENT_CATALOG_LIST,
  MCP_THEME_PRESETS,
  MCP_TOOL_DEFINITIONS,
  SCREEN_TEMPLATE_LIST,
  executeMcpTool,
  LIBRARY_TOOL_NAMES,
  type FlowLibraryAdapter,
  type WorkspaceAdapter,
} from './engine.js';
import { MCP_SERVER_VERSION } from './version.js';
import { generateSdkSetup } from './sdkCode.js';

export interface CreateMcpServerOptions {
  adapter: WorkspaceAdapter;
  actorName?: string;
  /** The workspace's flows. Adds an optional `draftId` to every tool. */
  library?: FlowLibraryAdapter;
  /** The Kopees API's address as phones know it. Pictures of icons come from there. */
  apiUrl?: string;
}

/**
 * Creates a fully configured, spec-compliant Kopees MCP Server using the
 * official @modelcontextprotocol/sdk with 40 safe tools, 7 live resources,
 * and 4 guided agent prompts.
 */
export function createKopeesMcpServer(options: CreateMcpServerOptions): McpServer {
  const { adapter, actorName = 'mcp-client', library, apiUrl } = options;
  const draftId = z.string().optional().describe('Flow to work on (draftId from list_flows). Defaults to the current flow');

  const server = new McpServer(
    {
      name: 'kopees',
      version: MCP_SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions:
        'Kopees MCP Server gives AI agents full, safe control over mobile SDUI onboarding flows—Design, Prototype, Branching, Theme, Layers, Elements, Screens, Flow Map Sticky Notes, Live Studio Preview, Validation, Analytics, and setup code for React Native, iOS, Android and Flutter apps. A workspace holds many flows: list_flows shows them, and tools work on the current one unless you pass a draftId. Every edit validates atomically against FlowSchema and pushes an Undo snapshot. Publishing OTA requires explicit confirm: true.',
    },
  );

  // -------------------------------------------------------------------------
  // 1. Register all 40 Safe Action Tools
  // -------------------------------------------------------------------------
  for (const tool of MCP_TOOL_DEFINITIONS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: library && !LIBRARY_TOOL_NAMES.has(tool.name) ? { ...tool.inputSchema.shape, draftId } : tool.inputSchema.shape,
        annotations: tool.annotations,
      },
      async (args) => {
        const result = await executeMcpTool(tool.name, args, adapter, { actor: actorName, library, apiUrl });
        if (!result.ok) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify(
                  {
                    ok: false,
                    tool: result.tool,
                    error: result.error,
                    revision: result.revision,
                  },
                  null,
                  2,
                ),
              },
            ],
          };
        }

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  ok: true,
                  tool: result.tool,
                  summary: result.summary,
                  revision: result.revision,
                  ...(result.warnings && result.warnings.length > 0 ? { warnings: result.warnings } : {}),
                  data: result.data,
                },
                null,
                2,
              ),
            },
          ],
        };
      },
    );
  }

  // -------------------------------------------------------------------------
  // 2. Register 7 Live Read-Only MCP Resources
  // -------------------------------------------------------------------------
  server.registerResource(
    'current-flow-json',
    'kopees://flow/current',
    {
      title: 'Current Active Flow JSON',
      description: 'Complete validated SDUI Flow JSON currently open in Kopees Studio.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const snap = await adapter.getSnapshot();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(snap.flow, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'current-flow-summary',
    'kopees://flow/summary',
    {
      title: 'Current Flow Summary & Graph',
      description: 'Compact overview of screens, layer types, branching rules, and active theme.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const snap = await adapter.getSnapshot();
      const summary = {
        id: snap.flow.id,
        name: snap.flow.name,
        placement: snap.flow.placement,
        version: snap.flow.version,
        revision: snap.revision,
        entryScreenId: snap.flow.entryScreenId,
        theme: snap.flow.theme,
        screens: snap.flow.screens.map((s, idx) => ({
          index: idx,
          id: s.id,
          name: s.name,
          layers: s.blocks.map((b) => ({ id: b.id, type: b.type })),
          next: s.next,
        })),
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(summary, null, 2),
          },
        ],
      };
    },
  );

  const sdkCodeResources = [
    ['react_native', 'react-native', 'React Native / Expo', 'text/typescript'],
    ['ios', 'ios', 'iOS (Swift)', 'text/x-swift'],
    ['android', 'android', 'Android (Kotlin)', 'text/x-kotlin'],
    ['flutter', 'flutter', 'Flutter (Dart)', 'text/x-dart'],
  ] as const;
  for (const [platform, path, name, mimeType] of sdkCodeResources) {
    server.registerResource(
      `${path}-sdk-code`,
      `kopees://code/${path}`,
      {
        title: `${name} SDK Snippet`,
        description: 'Ready-to-paste onboarding component wired to the active placement.',
        mimeType,
      },
      async (uri) => {
        const snap = await adapter.getSnapshot();
        return { contents: [{ uri: uri.href, mimeType, text: generateSdkSetup(platform, snap.flow).code }] };
      },
    );
  }

  server.registerResource(
    'element-catalog',
    'kopees://catalog/elements',
    {
      title: 'Composable Element Catalog',
      description: 'The composable block types that can be added to any screen.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(ELEMENT_CATALOG_LIST, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    'screen-templates',
    'kopees://catalog/screens',
    {
      title: 'Screen Templates Catalog',
      description: 'All 12 composable onboarding screen templates.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(SCREEN_TEMPLATE_LIST, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    'theme-presets',
    'kopees://catalog/themes',
    {
      title: 'Curated Theme Presets',
      description: 'All 6 Kopees theme presets with colors, gradients, and card effects.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(MCP_THEME_PRESETS, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    'workspace-activity',
    'kopees://workspace/activity',
    {
      title: 'Live Agent Activity Audit Log',
      description: 'Recent safe MCP actions executed against the Kopees workspace.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const snap = await adapter.getSnapshot();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(snap.activity, null, 2),
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // 3. Register 4 Guided Agent Prompts
  // -------------------------------------------------------------------------
  server.registerPrompt(
    'create-onboarding-flow',
    {
      title: 'Design a Mobile Onboarding Flow',
      description: 'Build a complete multi-screen onboarding experience tailored to a mobile app.',
      argsSchema: {
        appDescription: z.string().describe('What the mobile app does and its target audience'),
        screenCount: z.string().optional().describe('Target number of screens (default 5)'),
      },
    },
    async ({ appDescription, screenCount }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Design a high-converting ${screenCount ?? '5'}-screen mobile onboarding flow in Kopees for: ${appDescription}.

Steps:
1. Call get_flow_overview to inspect the workspace.
2. Start clean with load_flow_template({ template: "blank" }) or update existing screens.
3. Add a cohesive theme (apply_theme_preset or update_theme_tokens + set_theme_background_fill).
4. Add screens covering: Hook/Welcome, Personalization Quiz (with conditional branching), Value/Comparison or Social Proof, Permission or Loader, and Trial Timeline Handoff.
5. Wire conditional transitions with set_screen_transitions and verify with simulate_prototype_flow and validate_flow.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'retheme-onboarding',
    {
      title: 'Restyle Flow Brand Theme',
      description: 'Transform the active onboarding flow to match a specific visual mood or brand palette.',
      argsSchema: {
        brandMood: z.string().describe('Target brand aesthetic, colors, or reference app style'),
      },
    },
    async ({ brandMood }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Restyle the active Kopees onboarding flow to match this brand aesthetic: ${brandMood}.
Inspect current colors via get_flow_overview, then apply cohesive background fill (set_theme_background_fill), surface/text/primary tokens (update_theme_tokens), and refine typography or badge colors where needed. Verify legibility and run validate_flow.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'add-personalization-branch',
    {
      title: 'Wire Personalization Branching',
      description: 'Add a quiz question that conditionally routes users and personalizes downstream copy.',
      argsSchema: {
        questionTopic: z.string().describe('What personalization question to ask the user'),
      },
    },
    async ({ questionTopic }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Add a single-choice personalization quiz about "${questionTopic}" to the active flow, create tailored downstream messaging using {{answers.*}} copy interpolation ({{answers.key.label}} for a quiz option's words), wire conditional branching rules with set_screen_transitions, and verify every branch using simulate_prototype_flow.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'audit-and-optimize-flow',
    {
      title: 'Audit Conversion Flow & Annotate Map',
      description: 'Validate schema integrity, simulate user paths, and add review sticky notes onto the Flow Map.',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Audit the current Kopees onboarding flow:
1. Run get_flow_overview and validate_flow.
2. Run simulate_prototype_flow for key user answer combinations.
3. Review conversion friction, copy clarity, and layer hierarchy on each screen.
4. Leave 2–3 concise improvement notes on the Flow Map using add_sticky_note and switch Studio to Flow Map view with set_studio_view({ canvasView: "map" }).`,
          },
        },
      ],
    }),
  );

  return server;
}

/** @deprecated Renamed to {@link createKopeesMcpServer}. Kept so existing imports keep working. */
export const createOnboardKitMcpServer = createKopeesMcpServer;
