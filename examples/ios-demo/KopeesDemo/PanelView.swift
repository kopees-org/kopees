import Kopees
import SwiftUI

struct PanelView: View {
    @ObservedObject var demo: Demo

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button { demo.launch() } label: { Label("Launch onboarding", systemImage: "play.fill").bold() }
                    Button { Task { await demo.check() } } label: { Label("Check the setup", systemImage: "checkmark.seal") }
                } footer: {
                    Text("Drawn with SwiftUI by the native Kopees SDK \(KopeesClient.sdkVersion).")
                }
                Section("Where the flow comes from") {
                    Picker("Server", selection: demo.$server) { ForEach(Demo.Server.allCases) { Text($0.rawValue).tag($0) } }
                    if demo.server == .custom {
                        TextField("https://…", text: demo.$address).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    LabeledContent("Placement") {
                        TextField("Placement", text: demo.$placement).multilineTextAlignment(.trailing).textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                    LabeledContent("User ID", value: demo.userId)
                    Button("New user ID") { demo.newPerson() }
                    Picker("Appearance", selection: demo.$appearance) { ForEach(Demo.Appearance.allCases) { Text($0.rawValue).tag($0) } }
                }
                Section("Templates, not counted in analytics") {
                    ForEach(demo.templates) { template in
                        Button { demo.open(template) } label: {
                            LabeledContent(template.name) { Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary) }
                        }
                        .foregroundStyle(.primary)
                    }
                }
                if !demo.answers.isEmpty {
                    Section("Last answers") { ForEach(demo.answers, id: \.key) { LabeledContent($0.key, value: $0.value) } }
                }
                if !demo.entries.isEmpty {
                    Section("Log") {
                        ForEach(demo.entries) { entry in
                            Text("\(entry.at.formatted(date: .omitted, time: .standard))  \(entry.text)").font(.caption.monospaced()).textSelection(.enabled)
                        }
                    }
                }
            }
            .navigationTitle("Kopees Native")
        }
    }
}
