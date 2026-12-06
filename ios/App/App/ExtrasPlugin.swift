import Foundation
import UIKit
import Capacitor
import StoreKit
import UserNotifications

// Recursos nativos pequenos do jogo: vibração nos eventos, lembretes locais (próxima temporada e desafio do dia),
// pedido de avaliação da App Store e a folha de compartilhar (imagem do resultado).
// Tudo roda sem conta e sem servidor; os lembretes só são agendados depois que o jogador autoriza as notificações.
@objc(ExtrasPlugin)
public class ExtrasPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ExtrasPlugin"
    public let jsName = "Extras"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "vibrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pedirPermissaoLembretes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "agendarLembrete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelarLembrete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pedirAvaliacao", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "compartilhar", returnType: CAPPluginReturnPromise)
    ]

    // tipo: leve | medio | forte | sucesso | aviso | erro
    @objc func vibrar(_ call: CAPPluginCall) {
        let tipo = call.getString("tipo") ?? "leve"
        DispatchQueue.main.async {
            switch tipo {
            case "sucesso", "aviso", "erro":
                let g = UINotificationFeedbackGenerator()
                g.prepare()
                g.notificationOccurred(tipo == "sucesso" ? .success : tipo == "aviso" ? .warning : .error)
            default:
                let estilo: UIImpactFeedbackGenerator.FeedbackStyle = tipo == "forte" ? .heavy : tipo == "medio" ? .medium : .light
                let g = UIImpactFeedbackGenerator(style: estilo)
                g.prepare()
                g.impactOccurred()
            }
            call.resolve()
        }
    }

    // Pede a permissão uma vez (o sistema só mostra o aviso na primeira vez). Resolve com { concedida: Bool }.
    @objc func pedirPermissaoLembretes(_ call: CAPPluginCall) {
        let centro = UNUserNotificationCenter.current()
        centro.getNotificationSettings { ajustes in
            if ajustes.authorizationStatus == .notDetermined {
                centro.requestAuthorization(options: [.alert, .sound]) { ok, _ in
                    call.resolve(["concedida": ok])
                }
            } else {
                let ok = ajustes.authorizationStatus == .authorized || ajustes.authorizationStatus == .provisional
                call.resolve(["concedida": ok])
            }
        }
    }

    // Agenda (ou troca) um lembrete local. Sem permissão, não agenda e resolve com { agendado: false }.
    @objc func agendarLembrete(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let titulo = call.getString("titulo"), let corpo = call.getString("corpo") else {
            call.reject("id, titulo e corpo são obrigatórios")
            return
        }
        let segundos = max(5.0, call.getDouble("segundos") ?? 60)
        let centro = UNUserNotificationCenter.current()
        centro.getNotificationSettings { ajustes in
            let ok = ajustes.authorizationStatus == .authorized || ajustes.authorizationStatus == .provisional
            guard ok else {
                call.resolve(["agendado": false])
                return
            }
            centro.removePendingNotificationRequests(withIdentifiers: [id])
            let conteudo = UNMutableNotificationContent()
            conteudo.title = titulo
            conteudo.body = corpo
            conteudo.sound = .default
            let gatilho = UNTimeIntervalNotificationTrigger(timeInterval: segundos, repeats: false)
            centro.add(UNNotificationRequest(identifier: id, content: conteudo, trigger: gatilho)) { erro in
                call.resolve(["agendado": erro == nil])
            }
        }
    }

    @objc func cancelarLembrete(_ call: CAPPluginCall) {
        if let id = call.getString("id") {
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
        }
        call.resolve()
    }

    // O iOS decide se mostra a janela de avaliação (no máximo 3 vezes por ano); aqui só pedimos no momento certo.
    @objc func pedirAvaliacao(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let cena = self.bridge?.viewController?.view.window?.windowScene {
                SKStoreReviewController.requestReview(in: cena)
            }
            call.resolve()
        }
    }

    // imagem: PNG em base64 (sem o prefixo data:), texto: legenda opcional.
    @objc func compartilhar(_ call: CAPPluginCall) {
        let texto = call.getString("texto") ?? ""
        var itens: [Any] = []
        if let b64 = call.getString("imagem"), let dados = Data(base64Encoded: b64), let imagem = UIImage(data: dados) {
            itens.append(imagem)
        }
        if !texto.isEmpty { itens.append(texto) }
        guard !itens.isEmpty else {
            call.reject("Nada para compartilhar")
            return
        }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else {
                call.reject("Sem tela para compartilhar")
                return
            }
            let folha = UIActivityViewController(activityItems: itens, applicationActivities: nil)
            // No iPad a folha é um popover ancorado no meio da tela.
            if let pop = folha.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            folha.completionWithItemsHandler = { _, concluiu, _, _ in
                call.resolve(["compartilhado": concluiu])
            }
            vc.present(folha, animated: true)
        }
    }
}
