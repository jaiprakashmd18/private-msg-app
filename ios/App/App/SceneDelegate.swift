import UIKit
import Capacitor
import ContactsUI

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = LovelineViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

final class LovelineViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LovelineContactsPlugin())
    }
}

@objc(LovelineContactsPlugin)
final class LovelineContactsPlugin: CAPPlugin, CAPBridgedPlugin, CNContactPickerDelegate {
    let identifier = "LovelineContactsPlugin"
    let jsName = "LovelineContacts"
    let pluginMethods = [CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)]
    private var pendingCall: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pendingCall == nil,
                  let presenter = self.bridge?.viewController,
                  presenter.presentedViewController == nil else {
                call.reject("Contact picker is already open or unavailable")
                return
            }

            let picker = CNContactPickerViewController()
            picker.delegate = self
            picker.displayedPropertyKeys = [CNContactEmailAddressesKey, CNContactPhoneNumbersKey]
            self.pendingCall = call
            presenter.present(picker, animated: true)
        }
    }

    func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        resolve([])
    }

    func contactPicker(_ picker: CNContactPickerViewController, didSelect contacts: [CNContact]) {
        resolve(contacts.map { contact in
            [
                "email": contact.emailAddresses.map { $0.value as String },
                "tel": contact.phoneNumbers.map { $0.value.stringValue }
            ]
        })
    }

    private func resolve(_ contacts: [[String: [String]]]) {
        let call = pendingCall
        pendingCall = nil
        call?.resolve(["contacts": contacts])
    }
}
